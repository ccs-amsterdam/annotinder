import { lt, sql } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { adminLog, apiKeyUsage, securityLog } from "../db/schema/index.js";

// How long the logs are kept (docs/security.md "Logs and retention"): the
// hourly sweep (shared/sessions.ts `sweepExpiredSessions`, index.ts)
// deletes what is older. The study's history is part of the study and goes
// with it.

/** Days to keep each log (config.ts: `ANNOTINDER_SECURITY_LOG_DAYS`, `ANNOTINDER_ADMIN_LOG_DAYS`). */
export interface Retention {
  securityLogDays: number;
  adminLogDays: number;
}

export const DEFAULT_RETENTION: Retention = { securityLogDays: 365, adminLogDays: 730 };

/** Days a key's activity per day is kept: not a setting. */
export const KEY_USAGE_KEEP_DAYS = 90;

const daysAgo = (days: number) => sql`now() - make_interval(days => ${days})`;

/** Deletes the security log, admin log and key activity older than they are kept. */
export async function deleteOldLogs(db: Db, retention: Retention): Promise<void> {
  await db.delete(securityLog).where(lt(securityLog.at, daysAgo(retention.securityLogDays)));
  await db.delete(adminLog).where(lt(adminLog.at, daysAgo(retention.adminLogDays)));
  // Days are UTC days (shared/keyUsage.ts)
  await db
    .delete(apiKeyUsage)
    .where(lt(apiKeyUsage.day, sql`(now() AT TIME ZONE 'UTC')::date - ${KEY_USAGE_KEEP_DAYS}::int`));
}
