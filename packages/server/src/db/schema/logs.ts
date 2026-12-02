import { bigint, index, integer, jsonb, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { users } from "./accounts.js";
import { timestamptz } from "./columns.js";

// Logs and rate limits.

/**
 * What happened to a user's security (logins, keys, sensitive actions;
 * docs/security.md "Logs and retention"). address: the request's client
 * address (shared/clientAddress.ts), null where no request made it.
 * Deleted after `ANNOTINDER_SECURITY_LOG_DAYS` (shared/retention.ts).
 */
export const securityLog = pgTable(
  "security_log",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    userId: integer()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    at: timestamptz().notNull().defaultNow(),
    event: text().notNull(),
    details: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    address: text(),
  },
  (t) => [index("security_log_user").on(t.userId, t.at), index("security_log_at").on(t.at)],
);

/**
 * What admins did (by email: kept when the admin's account goes). Deleted
 * after `ANNOTINDER_ADMIN_LOG_DAYS` (shared/retention.ts).
 */
export const adminLog = pgTable(
  "admin_log",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    at: timestamptz().notNull().defaultNow(),
    admin: text().notNull(),
    action: text().notNull(),
    target: text().notNull(),
    details: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [index("admin_log_at").on(t.at)],
);

/**
 * Requests per key (an address, an account) and minute (src/shared/rateLimit.ts).
 * UNLOGGED (set in the custom migration): losing it in a crash only resets the counts.
 */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text().notNull(),
    minute: timestamptz().notNull(),
    count: integer().notNull().default(1),
  },
  (t) => [primaryKey({ name: "rate_limits_pkey", columns: [t.key, t.minute] })],
);
