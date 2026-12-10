import {
  RECRUITER_DAYS,
  designEndings,
  linkMaxCoders,
  linkParams,
  sessionItem,
  studyInvite,
  type RecruiterCounts,
  type RecruiterPage,
  type RecruiterView,
} from "@annotinder/contracts";
import { and, count, eq, gte, isNull, sql, type SQL } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { coderSessions, links, recruiterPages, studies } from "../db/schema/index.js";
import { sameText } from "./crypto.js";
import { deploymentRow } from "./deployments.js";
import { deployedDesignItems } from "./designVersions.js";

// The recruiter page (contracts recruiter.ts): what a crowd study's
// recruiter sees. Counts of sessions only: nothing of who the coders are or
// what they answered.

const DAY_MS = 24 * 60 * 60_000;

/** The researchers' view of a page row. */
export const toRecruiterPage = (row: typeof recruiterPages.$inferSelect): RecruiterPage => ({
  secret: row.secret,
  created: row.created,
});

/**
 * The crowd study whose recruiter page has this secret, by the study's
 * public id; null for any other secret, a suspended study or one without a
 * page. The secret is compared in constant time.
 */
export async function recruiterStudy(db: Db, publicId: string, secret: string): Promise<number | null> {
  const [row] = await db
    .select({ studyId: recruiterPages.studyId, secret: recruiterPages.secret })
    .from(recruiterPages)
    .innerJoin(studies, eq(studies.id, recruiterPages.studyId))
    .where(and(eq(studies.publicId, publicId), eq(studies.coderKind, "crowd"), isNull(studies.suspendedAt)));
  return row && sameText(row.secret, secret) ? row.studyId : null;
}

const outcome = sql<string | null>`${coderSessions.ended}->>'outcome'`;
const endedAt = sql`(${coderSessions.ended}->>'at')::timestamptz`;
const ended = (value: string) => sql<number>`count(*) FILTER (WHERE ${outcome} = ${value})`.mapWith(Number);
const tally = { started: count(), complete: ended("complete"), screenout: ended("screenout"), quit: ended("quit") };

/** The study's participants' sessions: not a researcher's own on the link. */
const participantsOf = (studyId: number) =>
  and(eq(coderSessions.studyId, studyId), eq(coderSessions.researcher, false));

/** Sessions started and ended per outcome, of those `where` selects, per UTC day of `at`. */
function perDay(db: Db, where: SQL | undefined, at: SQL) {
  const day = sql<string>`to_char(${at} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;
  return db
    .select({ day, ...tally })
    .from(coderSessions)
    .where(where)
    .groupBy(day);
}

/** The last `RECRUITER_DAYS` days (UTC, `YYYY-MM-DD`), oldest first. */
const lastDays = (now: Date) =>
  Array.from({ length: RECRUITER_DAYS }, (_, i) =>
    new Date(now.getTime() - (RECRUITER_DAYS - 1 - i) * DAY_MS).toISOString().slice(0, 10),
  );

/** The ended sessions of a count (none: zeros). */
const endedOf = (c: RecruiterCounts | undefined) => ({
  complete: c?.complete ?? 0,
  screenout: c?.screenout ?? 0,
  quit: c?.quit ?? 0,
});

/** The study's sessions: all of them, and per day the last days (started that day; ended that day). */
async function sessionCounts(db: Db, studyId: number, now: Date): Promise<Pick<RecruiterView, "total" | "days">> {
  const days = lastDays(now);
  const since = new Date(`${days[0]}T00:00:00Z`);
  const study = participantsOf(studyId);
  const [total] = await db.select(tally).from(coderSessions).where(study);
  const started = await perDay(db, and(study, gte(coderSessions.created, since)), sql`${coderSessions.created}`);
  const ends = await perDay(db, and(study, sql`${endedAt} >= ${since}`), endedAt);
  return {
    total: total!,
    days: days.map((day) => ({
      day,
      started: started.find((r) => r.day === day)?.started ?? 0,
      ...endedOf(ends.find((r) => r.day === day)),
    })),
  };
}

/** The study's links that aren't retired: open while not revoked or used up. */
async function studyLinks(db: Db, studyId: number, maxUses: number | undefined) {
  const rows = await db
    .select({ secret: links.secret, uses: links.uses, revokedAt: links.revokedAt })
    .from(links)
    .where(and(eq(links.studyId, studyId), isNull(links.retiredAt)))
    .orderBy(links.id);
  return rows.map((l) => ({
    secret: l.secret,
    open: l.revokedAt === null && (maxUses === undefined || l.uses < maxUses),
  }));
}

/** A study's recruiter page: its public title, links, URL parameters, endings and session counts. */
export async function recruiterView(db: Db, studyId: number, now = new Date()): Promise<RecruiterView> {
  const items = (await deployedDesignItems(db, studyId)) ?? [];
  const session = sessionItem(items);
  const [study] = await db
    .select({ coderKind: studies.coderKind, crowd: studies.crowd, redirectUrls: studies.redirectUrls })
    .from(studies)
    .where(eq(studies.id, studyId));
  const invite = studyInvite(study?.coderKind ?? null, study?.crowd);
  return {
    title: session?.public?.title ?? null,
    live: (await deploymentRow(db, studyId))?.active ?? false,
    links: await studyLinks(db, studyId, linkMaxCoders(invite)),
    params: linkParams(session, invite),
    endings: items.length ? designEndings(items, study?.redirectUrls ?? {}) : [],
    ...(await sessionCounts(db, studyId, now)),
  };
}
