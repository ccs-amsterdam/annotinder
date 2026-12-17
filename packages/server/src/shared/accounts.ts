import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  getTableColumns,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  not,
  notExists,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type {
  AccountDeletion,
  AccountRole,
  ApiKeyCreated,
  ApiKeyListed,
  ApiKeyResponse,
  ApiScope,
  KeyAudience,
  Limits,
  StudyKey,
  ServerSettings,
} from "@annotinder/contracts";
import { API_SCOPES, StudyKeySchema } from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import {
  apiKeys,
  coders,
  domainPlans,
  identities,
  oauthClients,
  plans,
  researcherRequests,
  roles,
  serverSettings,
  sessions,
  studies,
  units,
  users,
} from "../db/schema/index.js";
import { accountRole, anyOf, studyRole } from "../db/sql.js";
import { connectUserStudies } from "./connections.js";
import { randomToken, sha256Hex } from "./crypto.js";
import { HttpError } from "./http.js";
import { keyLastAddresses, keyUsageDays, type KeyUsage } from "./keyUsage.js";
import { endedSession, type EndedSession } from "./sessions.js";

// Users, their identities and roles, limits, and API keys (contracts
// account.ts, docs/accounts.md). A user is who logs in with an identity (the
// provider's `iss` + `sub`); the email address, from the latest login, is
// how people find each other. Roles are rows in `roles`, given to a user or
// to users with an email domain; `accountRole()` and `studyRole()`
// (db/sql.ts) apply them with the standard's safeguards.

export interface User {
  id: number;
  email: string;
  /** Their name at the provider, for display only; null: none (show the email address). */
  name: string | null;
  role: AccountRole;
}

const KEY_PREFIX = "atk_";

/** A key's row with the name of the assistant it was made for. */
type ApiKeyRow = typeof apiKeys.$inferSelect & { client: string | null };

function toApiKeyResponse(row: ApiKeyRow): ApiKeyResponse {
  return {
    id: row.id,
    label: row.label,
    prefix: row.prefix,
    scopes: row.scopes,
    studies: row.studyIds,
    expiresAt: row.expiresAt,
    audience: row.audience,
    client: row.client,
    created: row.created,
    lastUsed: row.lastUsed,
    revokedAt: row.revokedAt,
  };
}

/** A user's id, email, name and account role, to select. */
const userFields = { id: users.id, email: users.email, name: users.name, role: accountRole(users.id) };

/** Registered users first, then the most recently active. */
const mostRecentlyActive = [sql`${users.lastLoginAt} DESC NULLS LAST`, desc(users.id)];

/**
 * A registered user with this email, made if there is none (development
 * headers, the operator's command line, tests): the most recently active
 * one, else a shadow user made registered. Its address counts as verified
 * (these come from the operator, not a provider). Logins use `loginUser`.
 */
export async function ensureUser(db: Db, email: string): Promise<User> {
  const address = email.trim().toLowerCase();
  const [found] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.email, address), isNotNull(users.registeredAt)))
    .orderBy(...mostRecentlyActive)
    .limit(1);
  const [claimed] = found
    ? [found]
    : await db
        .update(users)
        .set({ registeredAt: sql`now()`, emailVerified: true })
        .where(and(eq(users.email, address), isNull(users.registeredAt)))
        .returning({ id: users.id });
  const [made] = claimed
    ? [claimed]
    : await db
        .insert(users)
        .values({ email: address, registeredAt: sql`now()`, emailVerified: true })
        .returning({ id: users.id });
  return (await userById(db, made!.id))!;
}

/** A user with their account role. */
async function userById(db: Db, id: number): Promise<User | null> {
  const [user] = await db.select(userFields).from(users).where(eq(users.id, id));
  return user ?? null;
}

/** Of users sharing an address, who it names: a registered user, the most recently active. */
const whoTheAddressNames = [desc(sql`${users.registeredAt} IS NOT NULL`), ...mostRecentlyActive];

/**
 * Who an email address is, to give them a role (study users, invitations):
 * the most recently active registered user with it, else its shadow user,
 * made if there is none (JIT account claiming: its owner's first login
 * claims it, docs/accounts.md).
 */
export async function userForEmail(db: Db, email: string): Promise<{ id: number; registered: boolean }> {
  const address = email.trim().toLowerCase();
  const [found] = await db
    .select({ id: users.id, registered: sql<boolean>`${users.registeredAt} IS NOT NULL` })
    .from(users)
    .where(eq(users.email, address))
    .orderBy(...whoTheAddressNames)
    .limit(1);
  if (found) return found;
  const [made] = await db
    .insert(users)
    .values({ email: address })
    .onConflictDoUpdate({
      target: users.email,
      targetWhere: isNull(users.registeredAt),
      set: { email: sql`excluded.email` },
    })
    .returning({ id: users.id });
  return { id: made!.id, registered: false };
}

/**
 * Who each of these (lowercase) addresses is, as `userForEmail` says, at
 * once: for linking a team's coders to logins (docs/coder-identity.md §2).
 */
export async function usersForEmails(db: Db, emails: readonly string[]): Promise<Map<string, number>> {
  if (emails.length === 0) return new Map();
  const given = sql`SELECT DISTINCT unnest(${sql.param([...emails])}::text[])`;
  await db.execute(
    sql`INSERT INTO ${users} ("email") SELECT e FROM (${given}) g(e)
        WHERE NOT EXISTS (SELECT 1 FROM ${users} u WHERE u."email" = g.e) ON CONFLICT DO NOTHING`,
  );
  const found = await db
    .selectDistinctOn([users.email], { id: users.id, email: users.email })
    .from(users)
    .where(anyOf(users.email, emails))
    .orderBy(users.email, ...whoTheAddressNames);
  return new Map(found.map((u) => [u.email, u.id]));
}

/**
 * Deletes those of these users that are shadow users with nothing of their
 * own any more: no roles, plan, limits or coders (a coder's address
 * changed, the coder was deleted or claimed by another login).
 */
export async function dropUnusedShadowUsers(db: Db, ids: readonly (number | null)[]): Promise<void> {
  const shadows = ids.filter((id): id is number => id !== null);
  if (shadows.length === 0) return;
  const theirs = (table: typeof roles | typeof coders) =>
    db
      .select({ one: sql`1` })
      .from(table)
      .where(eq(table.userId, users.id));
  await db
    .delete(users)
    .where(
      and(
        anyOf(users.id, shadows),
        isNull(users.registeredAt),
        isNull(users.planId),
        sql`${users.limits} = '{}'::jsonb`,
        notExists(theirs(roles)),
        notExists(theirs(coders)),
      ),
    );
}

/** Deletes these studies (cascading to their rows), and the shadow users that only their coders had. */
export async function deleteStudies(db: Db, which: SQL): Promise<{ id: number; name: string }[]> {
  const logins = await db
    .select({ userId: coders.userId })
    .from(coders)
    .innerJoin(studies, eq(studies.id, coders.studyId))
    .where(which);
  const deleted = await db.delete(studies).where(which).returning({ id: studies.id, name: studies.name });
  await dropUnusedShadowUsers(
    db,
    logins.map((c) => c.userId),
  );
  return deleted;
}

/** The conflict target of any role: the constraint roles_one_per_target. */
export const roleTarget = [roles.studyId, roles.userId, roles.emailDomain];

/**
 * Gives a user an account role on the server (`user`: none of their own); `granted_at` stays for an
 * unchanged role. A role above `user` answers their open request to become a researcher, if any.
 */
export async function setServerRole(
  db: Db,
  userId: number,
  role: AccountRole,
  grantedBy: string | null = null,
): Promise<void> {
  if (role === "user") {
    await db.delete(roles).where(and(isNull(roles.studyId), eq(roles.userId, userId), isNull(roles.emailDomain)));
    return;
  }
  await db
    .insert(roles)
    .values({ role, userId, grantedBy })
    .onConflictDoUpdate({
      target: roleTarget,
      set: {
        role: sql`excluded.role`,
        grantedBy: sql`excluded.granted_by`,
        grantedAt: sql`CASE WHEN ${roles.role} = excluded.role THEN ${roles.grantedAt} ELSE now() END`,
      },
    });
  await db
    .update(researcherRequests)
    .set({ decidedAt: sql`now()`, decidedBy: grantedBy, approved: true })
    .where(and(eq(researcherRequests.userId, userId), isNull(researcherRequests.decidedAt)));
}

/** Who someone is, as the provider says (oidc.ts). */
export interface Profile {
  email: string;
  /** The provider confirmed the address (`email_verified: true`). */
  emailVerified: boolean;
  /** For display only. */
  name: string | null;
}

/** A login, as the provider says (oidc.ts). */
export interface LoginIdentity extends Profile {
  iss: string;
  sub: string;
  mfa: boolean;
}

/**
 * The user who logs in (the lab's Authentication standard, "IBAC"): the
 * identity's user, with the email updated from the provider; else, for a
 * new identity, the shadow user of its verified email (JIT account
 * claiming), else a new user. An existing user also claims a shadow user of
 * their (new) email: its roles and plan move to them. Records the login
 * (`email_verified`, `has_mfa`, `last_login_at`, `reactivated_at` after a year away: a year
 * without logging in makes a user dormant). `admins` (`ANNOTINDER_ADMINS`)
 * get the admin role, if the provider confirmed their address.
 */
export async function loginUser(db: Db, login: LoginIdentity, admins: readonly string[]): Promise<User> {
  const email = login.email.trim().toLowerCase();
  const identity = and(eq(identities.iss, login.iss), eq(identities.sub, login.sub));
  return db.transaction(async (tx) => {
    const [known] = await tx.select({ userId: identities.userId }).from(identities).where(identity);
    let userId = known?.userId;
    if (userId === undefined) {
      const [shadow] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, email), isNull(users.registeredAt)));
      userId = shadow?.id ?? (await tx.insert(users).values({ email }).returning({ id: users.id }))[0]!.id;
      await tx.insert(identities).values({ iss: login.iss, sub: login.sub, userId });
    } else {
      await claimShadowUser(tx, userId, email);
    }
    await tx
      .update(users)
      .set({
        email,
        emailVerified: login.emailVerified,
        name: login.name,
        hasMfa: login.mfa,
        registeredAt: sql`COALESCE(${users.registeredAt}, now())`,
        reactivatedAt: sql`CASE WHEN ${users.lastLoginAt} < now() - interval '1 year' THEN now() ELSE ${users.reactivatedAt} END`,
        lastLoginAt: sql`now()`,
      })
      .where(eq(users.id, userId));
    // A shadow user's roles count from its first login: their studies' connections (shared/connections.ts)
    if (known === undefined) await connectUserStudies(tx, userId);
    await tx
      .update(identities)
      .set({ lastLoginAt: sql`now()` })
      .where(identity);
    // An address the provider didn't confirm names no admin, whatever AUTH_INSECURE_DISABLE_EMAIL_VERIFICATION lets log in
    if (login.emailVerified && admins.includes(email)) await setServerRole(tx, userId, "admin", "ANNOTINDER_ADMINS");
    return (await userById(tx, userId))!;
  });
}

/**
 * What the session check heard from the provider (shared/sessionTokens.ts):
 * the user's current email address, whether it confirmed it, and their
 * name. A new address replaces the stored one and claims its shadow user
 * as at a login only when it may (`claim`: confirmed, or
 * `AUTH_INSECURE_DISABLE_EMAIL_VERIFICATION`); an unconfirmed new address
 * leaves the stored one and its confirmation as they were. The stored
 * address the provider no longer confirms doesn't end the session; it
 * stops roles that need a verified address, and the next login.
 */
export async function updateProfile(
  db: Db,
  userId: number,
  profile: Profile,
  { claim }: { claim: boolean },
): Promise<void> {
  const email = profile.email.trim().toLowerCase();
  await db.transaction(async (tx) => {
    if (claim) await claimShadowUser(tx, userId, email);
    const address = claim
      ? { email, emailVerified: profile.emailVerified }
      : { emailVerified: sql<boolean>`${users.emailVerified} AND ${users.email} <> ${email}` };
    await tx
      .update(users)
      .set({ ...address, name: profile.name })
      .where(eq(users.id, userId));
  });
}

/** A shadow user with this email, other than `userId`, is claimed by it: its roles (and plan, if they have none) move over. */
async function claimShadowUser(db: Db, userId: number, email: string): Promise<void> {
  const [shadow] = await db
    .select({ id: users.id, planId: users.planId })
    .from(users)
    .where(and(eq(users.email, email), isNull(users.registeredAt), ne(users.id, userId)));
  if (!shadow) return;
  // An invitation unclaimed for 3 months is expired (docs/accounts.md "Safeguards"): its roles don't move
  await db.delete(roles).where(and(eq(roles.userId, shadow.id), lt(roles.grantedAt, sql`now() - interval '3 months'`)));
  // Roles the user already has in the same place win over the invitation's
  const own = alias(roles, "own");
  await db.delete(roles).where(
    and(
      eq(roles.userId, shadow.id),
      exists(
        db
          .select({ one: sql`1` })
          .from(own)
          .where(
            and(
              eq(own.userId, userId),
              sql`${own.studyId} IS NOT DISTINCT FROM ${roles.studyId}`,
              sql`${own.emailDomain} IS NOT DISTINCT FROM ${roles.emailDomain}`,
            ),
          ),
      ),
    ),
  );
  await db.update(roles).set({ userId }).where(eq(roles.userId, shadow.id));
  await claimShadowCoders(db, userId, shadow.id);
  await connectUserStudies(db, userId);
  await db
    .update(users)
    .set({ planId: sql`COALESCE(${users.planId}, ${shadow.planId})` })
    .where(eq(users.id, userId));
  await db.delete(users).where(eq(users.id, shadow.id));
}

/**
 * The coders linked to a shadow user move to the user who claims it
 * (docs/coder-identity.md §2); where the user is a coder of that study
 * already, that coder stays theirs and the other is linked to no one (a
 * claim link links it).
 */
async function claimShadowCoders(db: Db, userId: number, shadowId: number): Promise<void> {
  const own = alias(coders, "own");
  const theirsThere = db
    .select({ one: sql`1` })
    .from(own)
    .where(and(eq(own.studyId, coders.studyId), eq(own.userId, userId)));
  await db
    .update(coders)
    .set({ userId: sql`CASE WHEN ${exists(theirsThere)} THEN NULL ELSE ${userId}::int END` })
    .where(eq(coders.userId, shadowId));
}

/**
 * JIT re-claiming after changing login providers without account linking
 * (docs/accounts.md "Changing providers"): forgets every login identity and
 * ends all sessions; registered users become shadow users, claimed by the
 * next login with their (verified) email address. Their own roles count
 * from now, so the 3 months to claim them start now. Of users sharing an
 * email address, only the one who logged in last can be claimed.
 */
export async function resetIdentities(db: Db): Promise<{ users: number; unclaimable: number }> {
  return db.transaction(async (tx) => {
    await tx.delete(identities);
    await tx.delete(sessions);
    const registered = tx.select({ id: users.id }).from(users).where(isNotNull(users.registeredAt));
    await tx
      .update(roles)
      .set({ grantedAt: sql`now()` })
      .where(inArray(roles.userId, registered));
    // Users sharing the email who win over this one: a shadow user, or a later login
    const other = alias(users, "other");
    const reset = await tx
      .update(users)
      .set({ registeredAt: null })
      .where(
        and(
          isNotNull(users.registeredAt),
          sql`NOT EXISTS (${tx
            .select({ one: sql`1` })
            .from(other)
            .where(
              and(
                eq(other.email, users.email),
                ne(other.id, users.id),
                or(
                  isNull(other.registeredAt),
                  gt(other.lastLoginAt, users.lastLoginAt),
                  and(sql`${other.lastLoginAt} IS NOT DISTINCT FROM ${users.lastLoginAt}`, gt(other.id, users.id)),
                ),
              ),
            )})`,
        ),
      )
      .returning({ id: users.id });
    const left = await tx.$count(users, isNotNull(users.registeredAt));
    return { users: reset.length, unclaimable: left };
  });
}

/**
 * A new key for a user (all scopes unless given; an MCP key never has
 * `coders:details`), for the researcher API unless `audience` says the MCP
 * endpoint: returned this once, stored as a hash. Made only in a web session
 * with a recent login (step-up), through OAuth, or by the server's operator,
 * and never allowed sensitive actions (researcher/auth.ts).
 */
export async function createApiKey(
  db: Db,
  userId: number,
  key: {
    label: string;
    scopes?: ApiScope[];
    audience?: KeyAudience;
    expiresAt?: Date | null;
    clientId?: string | null;
    studies?: number[] | null;
  },
): Promise<ApiKeyCreated> {
  const secret = KEY_PREFIX + randomToken();
  const audience = key.audience ?? "api";
  const scopes = key.scopes ?? [...API_SCOPES];
  const [row] = await db
    .insert(apiKeys)
    .values({
      userId,
      label: key.label,
      keyHash: sha256Hex(secret),
      prefix: secret.slice(0, KEY_PREFIX.length + 6),
      scopes: audience === "mcp" ? scopes.filter((s) => s !== "coders:details") : scopes,
      audience,
      expiresAt: key.expiresAt ?? null,
      clientId: key.clientId ?? null,
      studyIds: keyStudies(key.studies),
    })
    .returning();
  const client = key.clientId ? await clientName(db, key.clientId) : null;
  return { ...toApiKeyResponse({ ...row!, client }), key: secret };
}

const clientName = async (db: Db, clientId: string) =>
  (await db.select({ name: oauthClients.name }).from(oauthClients).where(eq(oauthClients.clientId, clientId)))[0]
    ?.name ?? null;

/** A key's columns with its assistant's name (left join on `oauth_clients`). */
const apiKeyFields = { ...getTableColumns(apiKeys), client: oauthClients.name };

/**
 * The user's keys, with their activity per day and the address each last
 * came from (shared/keyUsage.ts; `pending`: what is still counted in memory,
 * written first).
 */
export async function listApiKeys(db: Db, userId: number, pending?: KeyUsage): Promise<ApiKeyListed[]> {
  const rows = await db
    .select(apiKeyFields)
    .from(apiKeys)
    .leftJoin(oauthClients, eq(oauthClients.clientId, apiKeys.clientId))
    .where(eq(apiKeys.userId, userId))
    .orderBy(asc(apiKeys.id));
  const ids = rows.map((row) => row.id);
  await pending?.flush(ids);
  const [usage, addresses] = await Promise.all([keyUsageDays(db, ids), keyLastAddresses(db, ids)]);
  return rows.map((row) => ({
    ...toApiKeyResponse(row),
    usage: usage.get(row.id)!,
    lastAddress: addresses.get(row.id) ?? null,
  }));
}

/** A key that works: not revoked, not expired. */
const activeKey = and(isNull(apiKeys.revokedAt), or(isNull(apiKeys.expiresAt), gt(apiKeys.expiresAt, sql`now()`)));

/** The studies a key may reach, as stored: none chosen (or none left) is every study. */
const keyStudies = (studies: number[] | null | undefined) => (studies?.length ? [...new Set(studies)] : null);

/**
 * The active keys that reach a study: of users with a role in it, and not
 * limited to other studies. With their activity per day (`pending`: what
 * is still counted in memory, written first), not their addresses (those
 * are their owners').
 */
export async function studyApiKeys(db: Db, studyId: number, pending?: KeyUsage): Promise<StudyKey[]> {
  const rows = await db
    .select({ ...apiKeyFields, email: users.email })
    .from(apiKeys)
    .innerJoin(users, eq(users.id, apiKeys.userId))
    .leftJoin(oauthClients, eq(oauthClients.clientId, apiKeys.clientId))
    .where(
      and(
        activeKey,
        isNotNull(studyRole(studyId, apiKeys.userId)),
        or(isNull(apiKeys.studyIds), sql`${studyId} = ANY(${apiKeys.studyIds})`),
      ),
    )
    .orderBy(asc(users.email), asc(apiKeys.id));
  const ids = rows.map((row) => row.id);
  await pending?.flush(ids);
  const usage = await keyUsageDays(db, ids);
  // Active keys only: no `revokedAt`
  return rows.map(({ email, ...row }) => ({
    ...StudyKeySchema.omit({ email: true, usage: true }).parse(toApiKeyResponse(row)),
    email,
    usage: usage.get(row.id)!,
  }));
}

/** Revokes one of the user's keys; null if they have no such key. */
export async function revokeApiKey(db: Db, userId: number, id: number): Promise<ApiKeyResponse | null> {
  const [row] = await db
    .update(apiKeys)
    .set({ revokedAt: sql`COALESCE(${apiKeys.revokedAt}, now())` })
    .where(and(eq(apiKeys.userId, userId), eq(apiKeys.id, id)))
    .returning();
  return row ? toApiKeyResponse({ ...row, client: row.clientId ? await clientName(db, row.clientId) : null }) : null;
}

/** One of the user's keys, whether it still works, and whether it was made through OAuth; null if they have no such key. */
export async function apiKeyOf(
  db: Db,
  userId: number,
  id: number,
): Promise<{ key: ApiKeyResponse; active: boolean; oauth: boolean } | null> {
  const [row] = await db
    .select({ ...apiKeyFields, active: sql<boolean>`${activeKey}` })
    .from(apiKeys)
    .leftJoin(oauthClients, eq(oauthClients.clientId, apiKeys.clientId))
    .where(and(eq(apiKeys.userId, userId), eq(apiKeys.id, id)));
  return row ? { key: toApiKeyResponse(row), active: row.active, oauth: row.clientId !== null } : null;
}

/** A key's scopes and studies after an edit (contracts `ApiKeyEdit`), and whether that gives it more. */
export function editedKey(
  key: Pick<ApiKeyResponse, "scopes" | "studies">,
  edit: { scopes?: ApiScope[]; studies?: number[] | null },
): { scopes: ApiScope[]; studies: number[] | null; widens: boolean } {
  const scopes = edit.scopes ? API_SCOPES.filter((s) => edit.scopes!.includes(s)) : key.scopes;
  const studies = edit.studies === undefined ? key.studies : keyStudies(edit.studies);
  const moreStudies = key.studies !== null && (studies === null || studies.some((id) => !key.studies!.includes(id)));
  return { scopes, studies, widens: moreStudies || scopes.some((s) => !key.scopes.includes(s)) };
}

/** Sets a key's scopes and studies. */
export async function updateApiKey(
  db: Db,
  id: number,
  change: { scopes: ApiScope[]; studies: number[] | null },
): Promise<ApiKeyResponse> {
  await db.update(apiKeys).set({ scopes: change.scopes, studyIds: change.studies }).where(eq(apiKeys.id, id));
  const [row] = await db
    .select(apiKeyFields)
    .from(apiKeys)
    .leftJoin(oauthClients, eq(oauthClients.clientId, apiKeys.clientId))
    .where(eq(apiKeys.id, id));
  return toApiKeyResponse(row!);
}

/**
 * Of these study ids, those the user can't limit a key to: studies that
 * don't exist or they have no role in (`anyStudy`: development headers,
 * every study).
 */
export async function studiesOutOfReach(
  db: Db,
  userId: number,
  ids: number[],
  { anyStudy = false } = {},
): Promise<number[]> {
  if (ids.length === 0) return [];
  const reached = await db
    .select({ id: studies.id })
    .from(studies)
    .where(and(inArray(studies.id, ids), anyStudy ? undefined : isNotNull(studyRole(studies.id, userId))));
  return ids.filter((id) => !reached.some((r) => r.id === id));
}

/** Who uses a key: its user, what the key allows and where, and the application it was made for. */
export interface KeyUser extends User {
  keyId: number;
  scopes: ApiScope[];
  /** The studies it may reach; null: every study the user has a role in. */
  studies: number[] | null;
  /** Where it works: the researcher API, or only the MCP endpoint. */
  audience: KeyAudience;
  /** The application it was made for through OAuth. */
  client: string | null;
}

/**
 * The user an API key belongs to, if the key is valid (not revoked or
 * expired) and the user isn't blocked. Its use is the caller's to count
 * (`KeyUsage`, shared/keyUsage.ts).
 */
export async function userForKey(db: Db, key: string): Promise<KeyUser | null> {
  if (!key.startsWith(KEY_PREFIX)) return null;
  const [row] = await db
    .select({
      ...userFields,
      keyId: apiKeys.id,
      scopes: apiKeys.scopes,
      studies: apiKeys.studyIds,
      audience: apiKeys.audience,
      clientId: apiKeys.clientId,
    })
    .from(apiKeys)
    .innerJoin(users, eq(users.id, apiKeys.userId))
    .where(and(eq(apiKeys.keyHash, sha256Hex(key)), activeKey, isNull(users.blockedAt)));
  if (!row) return null;
  const { clientId, ...user } = row;
  return { ...user, client: clientId ? await clientName(db, clientId) : null };
}

/** Revokes a key whatever its user (a reused OAuth code, oauth.ts). */
export async function revokeApiKeyById(db: Db, id: number): Promise<void> {
  await db
    .update(apiKeys)
    .set({ revokedAt: sql`COALESCE(${apiKeys.revokedAt}, now())` })
    .where(eq(apiKeys.id, id));
}

// ---- deleting an account -----------------------------------------------------

/** The server's admin role given to a user (also one the safeguards turned off, or a blocked user's). */
const adminRole = and(isNull(roles.studyId), isNotNull(roles.userId), eq(roles.role, "admin"));

/** Whether a user holds the server's admin role. */
export async function holdsAdminRole(db: Db, userId: number): Promise<boolean> {
  return (await db.$count(roles, and(adminRole, eq(roles.userId, userId)))) > 0;
}

/**
 * What deleting a user's account would do (contracts `AccountDeletion`).
 * Studies only they have a role in go with them. Studies others work in
 * never vanish with someone's account, and no study is left without an
 * ADMIN: those keep the account until they are sorted out.
 */
export async function accountDeletion(db: Db, userId: number): Promise<AccountDeletion | null> {
  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, userId));
  if (!user) return null;
  const others = alias(roles, "others");
  /** Someone else has a role in the study: another user, or an email domain. */
  const sharedWithOthers = exists(
    db
      .select({ one: sql`1` })
      .from(others)
      .where(and(eq(others.studyId, studies.id), sql`${others.userId} IS DISTINCT FROM ${userId}`)),
  );
  const owned = await db
    .select({ id: studies.id, name: studies.name, shared: sql<boolean>`${sharedWithOthers}` })
    .from(studies)
    .where(eq(studies.ownerId, userId))
    .orderBy(asc(studies.id));
  const anotherAdmin = exists(
    db
      .select({ one: sql`1` })
      .from(others)
      .where(and(eq(others.studyId, studies.id), eq(others.role, "ADMIN"), ne(others.userId, userId))),
  );
  const onlyAdminOf = await db
    .select({ id: studies.id, name: studies.name })
    .from(studies)
    .innerJoin(roles, and(eq(roles.studyId, studies.id), eq(roles.userId, userId), eq(roles.role, "ADMIN")))
    .where(and(sql`${studies.ownerId} IS DISTINCT FROM ${userId}`, not(anotherAdmin)))
    .orderBy(asc(studies.id));
  const named = ({ id, name }: { id: number; name: string }) => ({ id, name });
  return {
    email: user.email,
    studies: owned.filter((study) => !study.shared).map(named),
    blocking: [
      ...owned.filter((study) => study.shared).map((study) => ({ ...named(study), reason: "shared" as const })),
      ...onlyAdminOf.map((study) => ({ ...named(study), reason: "last_admin" as const })),
    ],
    lastAdmin:
      (await holdsAdminRole(db, userId)) && (await db.$count(roles, and(adminRole, ne(roles.userId, userId)))) === 0,
  };
}

/**
 * Deletes a user's account once they typed their email address (`confirm`):
 * the user with their logins, sessions, roles, API keys and security log,
 * and the studies only they have a role in, with all their data. Refused
 * (409) while `accountDeletion` says something keeps the account. Returns
 * what went; the caller drops the deleted studies' runtimes and revokes the
 * ended sessions' tokens.
 */
export async function deleteAccount(
  db: Db,
  userId: number,
  confirm: string,
): Promise<{ email: string; studies: { id: number; name: string }[]; sessions: EndedSession[] }> {
  return db.transaction(async (tx) => {
    const deletion = await accountDeletion(tx, userId);
    if (!deletion) throw new HttpError(404, "User not found");
    if (confirm.trim().toLowerCase() !== deletion.email)
      throw new HttpError(400, "Type the account's email address to confirm", "confirmation_mismatch");
    if (deletion.blocking.length > 0) {
      const names = deletion.blocking.map((study) => `'${study.name}'`).join(", ");
      throw new HttpError(
        409,
        `Others work in studies of this account, or it is their only ADMIN: sort out ${names} first`,
        "account_has_studies",
      );
    }
    if (deletion.lastAdmin)
      throw new HttpError(409, "This is the server's only admin: make another user admin first", "last_admin");
    const studyIds = deletion.studies.map((study) => study.id);
    if (studyIds.length > 0) await deleteStudies(tx, inArray(studies.id, studyIds));
    const ended = await tx.delete(sessions).where(eq(sessions.userId, userId)).returning(endedSession);
    await tx.delete(users).where(eq(users.id, userId));
    return { email: deletion.email, studies: deletion.studies, sessions: ended };
  });
}

// ---- registration ------------------------------------------------------------

/** Whether an email address is at a domain rule's domain (`uni.nl`, or `*.uni.nl` for subdomains too). */
export function emailAtDomain(email: string, domain: string): boolean {
  const host = email.slice(email.lastIndexOf("@") + 1).toLowerCase();
  if (domain.startsWith("*.")) {
    const base = domain.slice(2);
    return host === base || host.endsWith(`.${base}`);
  }
  return host === domain;
}

/** The role row that makes every user a researcher (`registration.open`). */
export const everyoneResearcher = and(
  isNull(roles.studyId),
  isNull(roles.userId),
  isNull(roles.emailDomain),
  eq(roles.role, "researcher"),
);

/**
 * The server's settings (one row; made with the defaults if it isn't there).
 * `registration.open` is the role row that makes every user a researcher.
 */
export async function getSettings(db: Db): Promise<ServerSettings> {
  await db.insert(serverSettings).values({}).onConflictDoNothing();
  const [row] = await db
    .select({
      settings: serverSettings,
      open: sql<boolean>`EXISTS (${db
        .select({ one: sql`1` })
        .from(roles)
        .where(everyoneResearcher)})`,
    })
    .from(serverSettings);
  const { settings, open } = row!;
  return {
    registration: { open, requests: settings.registration.requests ?? true },
    defaultPlanId: settings.defaultPlanId,
    unitBytes: settings.unitBytes,
    answerBytes: settings.answerBytes,
  };
}

// ---- limits ------------------------------------------------------------------

const LIMIT_KEYS = [
  "studies",
  "unitsPerStudy",
  "units",
  "codersPerStudy",
  "signInCodersPerStudy",
  "answersPerStudy",
] as const;

/** The more generous of two limits (null: no limit). */
const generous = (a: number | null, b: number | null) => (a === null || b === null ? null : Math.max(a, b));

/** Where limits come from besides a user's own plan and overrides: read once, for any number of users. */
export interface LimitRules {
  /** Every plan's limits, by its id. */
  plans: Map<number, Limits>;
  /** Email domains whose users get a plan. */
  domainPlans: { domain: string; planId: number | null }[];
  defaultPlanId: number | null;
}

export async function loadLimitRules(db: Db): Promise<LimitRules> {
  const allPlans = await db.select({ id: plans.id, limits: plans.limits }).from(plans);
  return {
    plans: new Map(allPlans.map((plan) => [plan.id, plan.limits])),
    domainPlans: await db.select().from(domainPlans),
    defaultPlanId: (await getSettings(db)).defaultPlanId,
  };
}

/**
 * A user's limits: their own plan, else the most generous of their email
 * domains' plans, else the default plan; then their personal overrides.
 */
export function limitsOf(user: { email: string; planId: number | null; limits: Limits }, rules: LimitRules): Limits {
  const base =
    (user.planId !== null ? rules.plans.get(user.planId) : undefined) ??
    domainLimits(user.email, rules) ??
    (rules.defaultPlanId !== null ? rules.plans.get(rules.defaultPlanId) : undefined) ??
    {};
  const limits: Limits = {};
  for (const key of LIMIT_KEYS) {
    const own = user.limits[key];
    limits[key] = own !== undefined ? own : (base[key] ?? null);
  }
  return limits;
}

/** The most generous limits of the plans of an address's email domains; undefined if none has a plan. */
function domainLimits(email: string, rules: LimitRules): Limits | undefined {
  const matching = rules.domainPlans
    .filter((rule) => rule.planId !== null && emailAtDomain(email, rule.domain) && rules.plans.has(rule.planId))
    .map((rule) => rules.plans.get(rule.planId!)!);
  if (matching.length === 0) return undefined;
  const limits: Limits = {};
  for (const key of LIMIT_KEYS) limits[key] = matching.map((plan) => plan[key] ?? null).reduce(generous);
  return limits;
}

/** A user's limits (`limitsOf`), read from the database. */
export async function effectiveLimits(db: Db, userId: number): Promise<Limits> {
  const [user] = await db
    .select({ email: users.email, planId: users.planId, limits: users.limits })
    .from(users)
    .where(eq(users.id, userId));
  return user ? limitsOf(user, await loadLimitRules(db)) : {};
}

/** What a user's owned studies hold. */
export async function usage(db: Db, userId: number): Promise<{ studies: number; units: number }> {
  const [owned] = await db.select({ n: count() }).from(studies).where(eq(studies.ownerId, userId));
  const [draftUnits] = await db
    .select({ n: count() })
    .from(units)
    .innerJoin(studies, eq(studies.id, units.studyId))
    .where(and(eq(studies.ownerId, userId), eq(units.inDraft, true)));
  return { studies: owned!.n, units: draftUnits!.n };
}
