import type { Context } from "hono";
import type { AccountRole, AdminUser } from "@annotinder/contracts";
import { and, desc, eq, exists, isNotNull, isNull, not, notExists, or, sql, type SQL } from "drizzle-orm";
import type { Env } from "../context.js";
import type { Db } from "../db/index.js";
import {
  adminLog,
  annotationValues,
  coderSessions,
  coders,
  identities,
  roles,
  studies,
  units,
  users,
} from "../db/schema/index.js";
import { accountRole, roleApplies } from "../db/sql.js";
import { holds, idIn } from "./search.js";

// What the server admin's API (researcher/admin*.ts) reads: users with where
// their role comes from, studies with how much they hold, and the log of what
// admins did. Never study data.

/** Server roles (not a study's). */
export const serverRole = isNull(roles.studyId);

/**
 * Users with their account role and where it comes from, whether they
 * claimed their account (`registered`), whether their invitation expired
 * (unclaimed 3 months after their first role), roles the safeguards turned
 * off, and whether they linked a login at the current provider (`issuer`).
 */
export function selectUsers(db: Db, issuer: string) {
  const registered = sql<boolean>`${users.registeredAt} IS NOT NULL`;
  // An invitation: the role it was given, which applies once they log in
  const invitedRole = db
    .select({
      role: sql`CASE max(CASE ${roles.role} WHEN 'admin' THEN 2 WHEN 'researcher' THEN 1 END) WHEN 2 THEN 'admin' WHEN 1 THEN 'researcher' END`,
    })
    .from(roles)
    .where(and(serverRole, eq(roles.userId, users.id)));
  const role = sql<AccountRole>`CASE WHEN ${registered} THEN ${accountRole(users.id)} ELSE COALESCE((${invitedRole}), 'user') END`;
  // Where their account role comes from: their own role, their domain's, or everyone's
  const roleVia = db
    .select({
      via: sql`CASE WHEN bool_or(${roles.userId} IS NOT NULL) THEN 'user' WHEN bool_or(${roles.emailDomain} IS NOT NULL) THEN 'domain' WHEN count(*) > 0 THEN 'everyone' END`,
    })
    .from(roles)
    .where(and(serverRole, or(not(registered), roleApplies(roles, users)), eq(roles.role, role)));
  const ownRoles = (where: SQL) =>
    db
      .select({ one: sql`1` })
      .from(roles)
      .where(and(eq(roles.userId, users.id), where));
  return db
    .select({
      user: users,
      role,
      roleVia: sql<AdminUser["roleVia"]>`(${roleVia})`,
      registered,
      invitationExpired: sql<boolean>`(${and(isNull(users.registeredAt), exists(ownRoles(sql`${roles.grantedAt} < now() - interval '3 months'`)))})`,
      rolesDisabled: sql<number>`(${db
        .select({ n: sql`count(*)::int` })
        .from(roles)
        .where(and(eq(roles.userId, users.id), isNotNull(users.registeredAt), not(roleApplies(roles, users))))})`,
      linked: sql<boolean>`${exists(
        db
          .select({ one: sql`1` })
          .from(identities)
          .where(
            and(eq(identities.userId, users.id), sql`rtrim(${identities.iss}, '/') = rtrim(${issuer}::text, '/')`),
          ),
      )}`,
      studies: sql<number>`(${db
        .select({ n: sql`count(*)::int` })
        .from(studies)
        .where(eq(studies.ownerId, users.id))})`,
    })
    .from(users)
    .$dynamic();
}

export type UserRow = Awaited<ReturnType<ReturnType<typeof selectUsers>["execute"]>>[number];

/** Studies with their owner and how much they hold. */
export function selectStudies(db: Db) {
  const counted = (table: typeof units | typeof coderSessions | typeof annotationValues, where?: SQL) =>
    sql<number>`(${db
      .select({ n: sql`count(*)::int` })
      .from(table)
      .where(and(eq(table.studyId, studies.id), where))})`;
  return db
    .select({
      id: studies.id,
      name: studies.name,
      owner: users.email,
      created: studies.created,
      archived: studies.archived,
      suspendedAt: studies.suspendedAt,
      units: counted(units, sql`${units.inDraft}`),
      coders: counted(coderSessions),
      answers: counted(annotationValues),
    })
    .from(studies)
    .leftJoin(users, eq(users.id, studies.ownerId))
    .$dynamic();
}

/**
 * The users the admin lists: not a shadow user that only links a team's
 * coders (docs/coder-identity.md §2), which is no invitation of theirs and
 * holds addresses only the study's researchers see.
 */
export function listedUsers(db: Db): SQL {
  const own = (table: typeof roles | typeof coders) =>
    db
      .select({ one: sql`1` })
      .from(table)
      .where(eq(table.userId, users.id));
  return or(isNotNull(users.registeredAt), exists(own(roles)), notExists(own(coders)))!;
}

/** The users that `q` finds: by email address or name. */
export function usersMatching(q: string): SQL | undefined {
  if (q === "") return undefined;
  return or(holds(users.email, q), holds(users.name, q));
}

/** When a user last logged in, for the users list's order: those who never did come last. */
const lastActive = sql`COALESCE(${users.lastLoginAt}, '-infinity'::timestamptz)`;

/** The users list's order: the most recently active first. */
export const usersOrder = [desc(lastActive), desc(users.id)];

/** The users after user `after` in the users list's order (`usersOrder`). */
export function usersAfter(db: Db, after: number | undefined): SQL | undefined {
  if (after === undefined) return undefined;
  const cursor = db.select({ at: lastActive, id: users.id }).from(users).where(eq(users.id, after));
  return sql`(${lastActive}, ${users.id}) < (${cursor})`;
}

/** The studies that `q` finds: by name, owner's email address, or id. */
export function studiesMatching(q: string): SQL | undefined {
  if (q === "") return undefined;
  const id = idIn(q);
  return or(holds(studies.name, q), holds(users.email, q), id === null ? undefined : eq(studies.id, id));
}

/** The admin log entries that `q` finds: by admin, action or target. */
export function logMatching(q: string): SQL | undefined {
  if (q === "") return undefined;
  return or(holds(adminLog.admin, q), holds(adminLog.action, q), holds(adminLog.target, q));
}

/** Records what the admin behind a request did (`admin_log`). */
export const adminLogger =
  (db: Db) =>
  (c: Context<Env>, action: string, target: string, details: object = {}) =>
    db
      .insert(adminLog)
      .values({ admin: c.get("researcher").email, action, target, details: details as Record<string, unknown> });
