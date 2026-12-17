import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { ApiScope, DetailsShown, KeyAudience, Limits, UserSettings } from "@annotinder/contracts";
import { timestamptz } from "./columns.js";
import { studies } from "./studies.js";

// Accounts and the server (docs/accounts.md, docs/security.md).

/** Plans: limits on what researchers may create (studies, units, coders, ...). */
export const plans = pgTable("plans", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique("plans_name_key"),
  limits: jsonb().$type<Limits>().notNull().default({}),
});

/**
 * People who log in (researchers, admins; coders don't need an account).
 * plan_id and limits override the default plan; blocked_at: no access.
 * registered_at NULL: a shadow user, made when a role was granted to an
 * email address before its owner logged in (one per address).
 * reactivated_at: unblocked or recovered; roles granted before it need a
 * second factor (role resolution, `roleApplies`).
 */
export const users = pgTable(
  "users",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    email: text().notNull(),
    /** Their name at the provider (`name`), from the latest login or session check; for display only. */
    name: text(),
    planId: integer().references(() => plans.id, { onDelete: "set null" }),
    limits: jsonb().$type<Limits>().notNull().default({}),
    created: timestamptz().notNull().defaultNow(),
    lastLoginAt: timestamptz(),
    blockedAt: timestamptz(),
    registeredAt: timestamptz(),
    /** The provider confirmed the address at the latest login (`email_verified: true`); NULL for shadow users. */
    emailVerified: boolean(),
    hasMfa: boolean().notNull().default(false),
    reactivatedAt: timestamptz(),
    /** Their own settings (contracts `UserSettings`: theme, keys), on every device. */
    settings: jsonb().$type<UserSettings>().notNull().default({}),
    /** Who among their connections sees their name and address (contracts `DetailsShown`). */
    detailsShown: text().$type<DetailsShown>().notNull().default("shared"),
  },
  (t) => [
    index("users_email").on(t.email),
    uniqueIndex("users_shadow_email")
      .on(t.email)
      .where(sql`${t.registeredAt} IS NULL`),
    // Addresses are compared as stored: always lowercase
    check("users_email_lower_check", sql`${t.email} = lower(${t.email})`),
    check("users_details_shown_check", sql`${t.detailsShown} IN ('shared', 'always')`),
  ],
);

/**
 * Connections between users (docs/coder-identity.md §5): a team's coder who
 * joined and the study's researchers, and researchers of the same study.
 * One row per pair (user_a < user_b); never removed, but whether one sees
 * the other's name and address depends on what they share now
 * (shared/connections.ts). Registered users only.
 */
export const connections = pgTable(
  "connections",
  {
    userA: integer()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    userB: integer()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    created: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "connections_pkey", columns: [t.userA, t.userB] }),
    index("connections_user_b").on(t.userB),
    check("connections_order_check", sql`${t.userA} < ${t.userB}`),
  ],
);

/** A user's own private tags on a connection (only they see them). */
export const connectionNotes = pgTable(
  "connection_notes",
  {
    userId: integer()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    otherId: integer()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tags: text().array().notNull(),
  },
  (t) => [primaryKey({ name: "connection_notes_pkey", columns: [t.userId, t.otherId] })],
);

/** Accounts from identity providers: the issuer's subject, linked to a user. */
export const identities = pgTable(
  "identities",
  {
    iss: text().notNull(),
    sub: text().notNull(),
    userId: integer()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    linkedAt: timestamptz().notNull().defaultNow(),
    lastLoginAt: timestamptz(),
  },
  (t) => [primaryKey({ name: "identities_pkey", columns: [t.iss, t.sub] }), index("identities_user").on(t.userId)],
);

/**
 * Roles: on the server (study_id NULL: researcher, admin) or on a study
 * (READ, WRITE, ADMIN), for a user, everyone with an email at a domain, or
 * everyone (require_email: with a non-empty email). Admin roles go to users
 * only. One role per target (`roles_one_per_target`). Which roles apply:
 * `roleApplies` (src/db/sql.ts).
 */
export const roles = pgTable(
  "roles",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    role: text().notNull(),
    studyId: integer().references(() => studies.id, { onDelete: "cascade" }),
    userId: integer().references(() => users.id, { onDelete: "cascade" }),
    emailDomain: text(),
    requireEmail: boolean().notNull().default(true),
    grantedAt: timestamptz().notNull().defaultNow(),
    grantedBy: text(),
  },
  (t) => [
    index("roles_study").on(t.studyId),
    index("roles_user").on(t.userId),
    // One role per target: a user, a domain or everyone, on the server or on a study (NULLs count as equal)
    unique("roles_one_per_target").on(t.studyId, t.userId, t.emailDomain).nullsNotDistinct(),
    // Domains are compared as stored: always lowercase
    check("roles_email_domain_lower_check", sql`${t.emailDomain} = lower(${t.emailDomain})`),
    check(
      "roles_role_fits_context",
      sql`(${t.studyId} IS NULL AND ${t.role} IN ('researcher', 'admin')) OR (${t.studyId} IS NOT NULL AND ${t.role} IN ('READ', 'WRITE', 'ADMIN'))`,
    ),
    check("roles_admin_by_user", sql`${t.role} NOT IN ('admin', 'ADMIN') OR ${t.userId} IS NOT NULL`),
  ],
);

/** Users asking for researcher access, and the admin's decision. */
export const researcherRequests = pgTable("researcher_requests", {
  userId: integer()
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  message: text().notNull().default(""),
  at: timestamptz().notNull().defaultNow(),
  decidedAt: timestamptz(),
  decidedBy: text(),
  approved: boolean(),
});

/**
 * The server's settings: one row. registration: { requests } (whether users
 * may ask for researcher access); the default plan; the most a unit's data
 * (unit_bytes) or one answer (answer_bytes) may take.
 */
export const serverSettings = pgTable(
  "server_settings",
  {
    id: boolean().primaryKey().default(true),
    registration: jsonb().$type<{ requests?: boolean }>().notNull().default({ requests: true }),
    defaultPlanId: integer().references(() => plans.id),
    unitBytes: integer().notNull().default(262144),
    answerBytes: integer().notNull().default(65536),
  },
  (t) => [check("server_settings_one_row", sql`${t.id}`)],
);

/** Email domains whose users get a plan. */
export const domainPlans = pgTable("domain_plans", {
  domain: text().primaryKey(),
  planId: integer().references(() => plans.id, { onDelete: "set null" }),
});

/**
 * Login sessions (a cookie; key_hash: its hash). mfa: logged in with a
 * second factor; auth_time: when the provider authenticated the user;
 * issuer: the identity provider; last_active_at: the user's last activity
 * (a session ends after `AUTH_SESSION_IDLE` without, or `AUTH_SESSION_MAX`
 * after created); step_up_at: the last sensitive action (step-up);
 * id_token: the latest ID token, to end the provider's session at logout;
 * refresh_token: the provider's offline refresh token, for the session
 * check; checked_at: the last session check, or attempt at one. Both
 * tokens are encrypted (shared/sessionTokens.ts), never sent to clients,
 * and deleted with the row. device: the browser at login, coarsely
 * ("Firefox on Linux", shared/device.ts), and address: the client address
 * at login (shared/clientAddress.ts), for the user's list of sessions.
 */
export const sessions = pgTable(
  "sessions",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: integer()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    keyHash: text().notNull().unique("sessions_key_hash_key"),
    mfa: boolean().notNull().default(false),
    created: timestamptz().notNull().defaultNow(),
    lastActiveAt: timestamptz().notNull().defaultNow(),
    authTime: timestamptz(),
    stepUpAt: timestamptz(),
    issuer: text().notNull().default(""),
    idToken: text(),
    refreshToken: text(),
    checkedAt: timestamptz().notNull().defaultNow(),
    device: text(),
    address: text(),
  },
  (t) => [index("sessions_user").on(t.userId)],
);

/** API keys for the researcher API (stored as hashes; prefix: to recognize one). */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    userId: integer()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    label: text().notNull(),
    keyHash: text().notNull().unique("api_keys_key_hash_key"),
    prefix: text().notNull(),
    /** Contracts `API_SCOPES`; keys from before scopes have all but `coders:details` (personal data: only when chosen). */
    scopes: text()
      .array()
      .$type<ApiScope[]>()
      .notNull()
      .default(sql`ARRAY['studies:read', 'studies:write', 'studies:deploy', 'results:read']::text[]`),
    /** NULL: until revoked. */
    expiresAt: timestamptz(),
    /** Where it works (contracts `KEY_AUDIENCES`): the researcher API, or only the MCP endpoint. */
    audience: text().$type<KeyAudience>().notNull().default("api"),
    /** The application it was made for through OAuth; NULL for a key made by hand. */
    clientId: text().references(() => oauthClients.clientId, { onDelete: "set null" }),
    /** The studies it may reach (ids; a deleted study's stays, reaching nothing); NULL: every study the user has a role in. */
    studyIds: integer().array(),
    created: timestamptz().notNull().defaultNow(),
    lastUsed: timestamptz(),
    revokedAt: timestamptz(),
  },
  (t) => [index("api_keys_user").on(t.userId), check("api_keys_audience_check", sql`${t.audience} IN ('api', 'mcp')`)],
);

/**
 * A key's activity per day (UTC): its requests, of which writes (not GET;
 * an MCP call counts once), and the client address it last came from that
 * day. Counted in memory and written at most once a minute per key
 * (shared/keyUsage.ts); deleted after 90 days (shared/retention.ts).
 */
export const apiKeyUsage = pgTable(
  "api_key_usage",
  {
    keyId: integer()
      .notNull()
      .references(() => apiKeys.id, { onDelete: "cascade" }),
    day: date({ mode: "string" }).notNull(),
    requests: integer().notNull().default(0),
    writes: integer().notNull().default(0),
    lastAddress: text(),
  },
  (t) => [primaryKey({ name: "api_key_usage_pkey", columns: [t.keyId, t.day] }), index("api_key_usage_day").on(t.day)],
);

/**
 * AI assistants (OAuth clients, docs/api/mcp.md): a client ID metadata
 * document (`client_id` is its https URL, fetched and cached:
 * `fetched_at`) or registered here (RFC 7591).
 */
export const oauthClients = pgTable(
  "oauth_clients",
  {
    clientId: text().primaryKey(),
    kind: text().$type<"metadata" | "registered">().notNull(),
    name: text().notNull(),
    uri: text(),
    redirectUris: jsonb().$type<string[]>().notNull(),
    created: timestamptz().notNull().defaultNow(),
    fetchedAt: timestamptz(),
  },
  (t) => [check("oauth_clients_kind", sql`${t.kind} IN ('metadata', 'registered')`)],
);

/**
 * An authorization request: waiting for the researcher's consent, then
 * (`user_id` set) holding the code, which the token endpoint exchanges once
 * for an API key (`api_key_id`). Codes are stored as hashes.
 */
export const oauthRequests = pgTable("oauth_requests", {
  id: text().primaryKey(),
  clientId: text()
    .notNull()
    .references(() => oauthClients.clientId, { onDelete: "cascade" }),
  redirectUri: text().notNull(),
  codeChallenge: text().notNull(),
  /** Asked for; on approval, what the researcher allowed. */
  scopes: text().array().$type<ApiScope[]>().notNull(),
  /** On approval: the studies the key may reach; NULL: all. */
  studyIds: integer().array(),
  state: text(),
  resource: text().notNull(),
  expires: timestamptz().notNull(),
  userId: integer().references(() => users.id, { onDelete: "cascade" }),
  lifetimeDays: integer(),
  codeHash: text().unique("oauth_requests_code_hash_key"),
  codeExpires: timestamptz(),
  usedAt: timestamptz(),
  apiKeyId: integer().references(() => apiKeys.id, { onDelete: "set null" }),
});
