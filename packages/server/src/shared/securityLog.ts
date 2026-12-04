import { and, desc, eq, gt, lt, or, sql } from "drizzle-orm";
import {
  ACCOUNT_ACTIVITY_DAYS,
  type AccountActivity,
  type AccountActivityPage,
  type SecurityEvent,
} from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { securityLog as securityLogTable, studies } from "../db/schema/index.js";

/**
 * Records a security event of a user (`security_log`, docs/security.md):
 * their logins and linked identities, sessions ended, API keys made,
 * changed and revoked, and what they did that can't be undone or changes
 * who has access: studies exported and deleted, answers reset, a study's
 * users, key scopes and AI access changed. `address`: the client address of
 * the request that did it (`recordedAddress`, shared/clientAddress.ts).
 */
export async function securityLog(
  db: Db,
  userId: number,
  event: SecurityEvent,
  details: Record<string, unknown> = {},
  address: string | null = null,
): Promise<void> {
  await db.insert(securityLogTable).values({ userId, event, details, address });
}

/** A login provider by its host ("login.uni.nl"), else as it is named. */
function providerHost(issuer: string): string {
  try {
    return new URL(issuer).host;
  } catch {
    return issuer;
  }
}

/** How many an entry is about: sessions ended, answers reset, users changed. */
function countOf(details: Record<string, unknown>): number | undefined {
  if (typeof details.others === "number") return details.others;
  if (typeof details.retired === "number") return details.retired;
  if (Array.isArray(details.changes)) return details.changes.length;
  return undefined;
}

/** What an entry shows of its details (contracts `AccountActivity`): never ids, scopes or others' addresses. */
function shownDetails(details: Record<string, unknown>, studyName: string | null): AccountActivity["details"] {
  const count = countOf(details);
  return {
    ...(typeof details.issuer === "string" ? { provider: providerHost(details.issuer) } : {}),
    ...(typeof details.mfa === "boolean" ? { mfa: details.mfa } : {}),
    ...(details.stepUp === true ? { stepUp: true } : {}),
    ...(typeof details.label === "string" ? { key: details.label } : {}),
    ...(typeof details.studyId === "number"
      ? { study: studyName ?? (typeof details.name === "string" ? details.name : null) }
      : {}),
    ...(count !== undefined ? { count } : {}),
    ...(typeof details.setting === "string" ? { setting: details.setting } : {}),
  };
}

/**
 * A page of the user's recent account activity (`GET /me/activity`): their
 * security log of the last `ACCOUNT_ACTIVITY_DAYS` days, newest first, before
 * the entry `before` if given. A study is named as it is called now.
 */
export async function accountActivity(
  db: Db,
  userId: number,
  { before, limit }: { before?: number; limit: number },
): Promise<AccountActivityPage> {
  const log = securityLogTable;
  const cursor = before
    ? db
        .select({ at: log.at })
        .from(log)
        .where(and(eq(log.id, before), eq(log.userId, userId)))
    : null;
  const rows = await db
    .select({ entry: log, studyName: studies.name })
    .from(log)
    .leftJoin(studies, sql`${studies.id} = (${log.details}->>'studyId')::int`)
    .where(
      and(
        eq(log.userId, userId),
        gt(log.at, sql`now() - make_interval(days => ${ACCOUNT_ACTIVITY_DAYS})`),
        cursor ? or(lt(log.at, sql`(${cursor})`), and(eq(log.at, sql`(${cursor})`), lt(log.id, before!))) : undefined,
      ),
    )
    .orderBy(desc(log.at), desc(log.id))
    .limit(limit + 1);
  const events = rows.slice(0, limit).map(({ entry, studyName }) => ({
    id: entry.id,
    at: entry.at,
    event: entry.event,
    address: entry.address,
    device: typeof entry.details.device === "string" ? entry.details.device : null,
    details: shownDetails(entry.details, studyName),
  }));
  return { events, ...(rows.length > limit ? { next: events[events.length - 1]!.id } : {}) };
}
