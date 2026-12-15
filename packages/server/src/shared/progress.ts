import { listSetGroups } from "./sets.js";
import {
  TEST_SET,
  TEST_SET_TYPES,
  type CoderProgress,
  type SessionsQuery,
  type TestSetType,
  type StudyOverview,
  signsIn,
} from "@annotinder/contracts";
import { designVersionItems } from "./designVersions.js";
import {
  and,
  asc,
  count,
  countDistinct,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  max,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { rows, type Db } from "../db/index.js";
import { anyOf } from "../db/sql.js";
import {
  annotationValues as a,
  coderSessions,
  coders,
  designVersions,
  links,
  unitCodings,
  unitSetMembers,
  unitSets,
  units,
} from "../db/schema/index.js";
import { getDeployment, loopQuestions } from "./deployments.js";
import { accessOf, accessRules, coderValues } from "./coders.js";
import { olderThan } from "./paging.js";
import { holds, idIn } from "./search.js";
import { signsInWhere } from "./studyCoders.js";

const DAY_MS = 24 * 60 * 60_000;

/** Live answers given by coders (not assigned by the server). */
const given = (studyId: number) => and(eq(a.studyId, studyId), isNull(a.retiredAt), eq(a.assigned, false));

/** Answers of these sessions; `undefined`: of every session. */
const answersOf = (sessionIds: readonly number[] | undefined) =>
  sessionIds === undefined ? undefined : anyOf(a.sessionId, sessionIds);

const ACTIVITY_DAYS = 30;

/** A loop of the live design version, with per session id the units finished in it. */
interface LoopFinished {
  loop: string;
  title: string;
  perCoder: Map<number, number>;
}

/**
 * Units finished per coder, for each loop of the live design version: every question
 * of the loop has a live answer (the rule of `listFinished`). Of these sessions only, if given.
 */
async function finishedPerLoop(db: Db, studyId: number, sessionIds?: readonly number[]): Promise<LoopFinished[]> {
  const result: LoopFinished[] = [];
  const deployment = await getDeployment(db, studyId);
  if (!deployment) return result;
  for (const { loop, title, variables: questions } of await loopQuestions(db, studyId, deployment.designVersionId)) {
    const variables = [...new Set(questions)];
    if (variables.length === 0) continue;
    // (unit, coder) pairs with a live answer to every question of the loop
    const finished = db
      .select({ sessionId: a.sessionId })
      .from(a)
      .where(
        and(
          eq(a.studyId, studyId),
          isNotNull(a.unitId),
          isNull(a.retiredAt),
          inArray(a.variable, variables),
          answersOf(sessionIds),
        ),
      )
      .groupBy(a.unitId, a.sessionId)
      .having(sql`count(DISTINCT ${a.variable}) = ${variables.length}`)
      .as("finished");
    const rows = await db
      .select({ sessionId: finished.sessionId, n: count() })
      .from(finished)
      .groupBy(finished.sessionId);
    result.push({ loop, title, perCoder: new Map(rows.map((r) => [r.sessionId, r.n])) });
  }
  return result;
}

/**
 * Per session, the deployed test units it finished, of how many (contracts
 * `CoderProgress.testUnits`; docs/architecture.md §6): those of `test_set`.
 * Counted for sessions that were routed in a loop; for these sessions only, if given.
 */
async function testUnitProgress(db: Db, studyId: number, deployed: boolean, sessionIds?: readonly number[]) {
  const members = deployed
    ? await db
        .select({ name: sql<TestSetType>`${unitSets.name}`, unitId: unitSetMembers.unitId })
        .from(unitSets)
        .innerJoin(unitSetMembers, eq(unitSetMembers.setId, unitSets.id))
        .where(
          and(
            eq(unitSets.studyId, studyId),
            eq(unitSets.live, true),
            eq(unitSets.grp, TEST_SET),
            inArray(unitSets.name, [...TEST_SET_TYPES]),
          ),
        )
    : [];
  const doneRows = members.length
    ? await db
        .selectDistinct({ sessionId: unitCodings.sessionId, unitId: unitCodings.unitId })
        .from(unitCodings)
        .where(
          and(
            eq(unitCodings.studyId, studyId),
            anyOf(unitCodings.unitId, [...new Set(members.map((m) => m.unitId))]),
            sessionIds === undefined ? undefined : anyOf(unitCodings.sessionId, sessionIds),
          ),
        )
    : [];
  const done = new Map<number, Set<number>>();
  for (const r of doneRows) done.set(r.sessionId, (done.get(r.sessionId) ?? new Set()).add(r.unitId));
  return (sessionId: number, assignments: Record<string, unknown>) => {
    const out: CoderProgress["testUnits"] = {};
    if (Object.keys(assignments ?? {}).length === 0) return out;
    for (const kind of TEST_SET_TYPES) {
      const unitIds = new Set(members.filter((m) => m.name === kind).map((m) => m.unitId));
      if (unitIds.size === 0) continue;
      out[kind] = { done: [...unitIds].filter((id) => done.get(sessionId)?.has(id)).length, total: unitIds.size };
    }
    return out;
  };
}

/** The live design version's items; null before the first deploy. */
async function deployedItems(db: Db, studyId: number) {
  const deployment = await getDeployment(db, studyId);
  const [deployed] = deployment
    ? await db
        .select({ items: designVersions.items, session: designVersions.session })
        .from(designVersions)
        .where(eq(designVersions.id, deployment.designVersionId))
    : [];
  return deployed ? designVersionItems(deployed) : null;
}

/**
 * Whether sessions show the address their coder signed in with: only those
 * of coders who sign in. Whether the study has any.
 */
export async function showsSessionEmails(db: Db, studyId: number): Promise<boolean> {
  return (await db.$count(coders, and(eq(coders.studyId, studyId), signsInWhere))) > 0;
}

/** What the caller may find sessions by: coders' details, and the addresses sessions signed in with. */
export interface SessionSearch {
  details: boolean;
  emails: boolean;
}

/**
 * The sessions a query of `GET /sessions` selects (contracts
 * `SessionsQuery`): `q` finds a session by its coder's pseudo-ID or id, a
 * number by session id; with `details` also by the coder's name, email
 * address or participant id, and with `emails` by the address it signed in with;
 * `coder`: only that coder's sessions.
 */
export function sessionsWhere(
  { q = "", requested, signedIn, coder }: SessionsQuery,
  may: SessionSearch,
): SQL | undefined {
  return and(
    q === "" ? undefined : sessionsMatching(q, may),
    coder === undefined ? undefined : eq(coderSessions.coder, coder),
    requested ? isNotNull(coderSessions.deletionRequest) : undefined,
    signedIn ? (may.emails ? isNotNull(coderSessions.email) : sql`false`) : undefined,
  );
}

function sessionsMatching(q: string, may: SessionSearch): SQL | undefined {
  const id = idIn(q);
  return or(
    holds(coders.pseudoId, q),
    holds(coders.coder, q),
    id === null ? undefined : eq(coderSessions.id, id),
    ...(may.details ? [holds(coders.name, q), holds(coders.email, q), holds(coders.participantId, q)] : []),
    may.emails ? holds(coderSessions.email, q) : undefined,
  );
}

/** A page of `GET /sessions`: at most `limit` sessions after the session `after` (newest first), of those `where` selects. */
export interface SessionsPage {
  after?: number;
  limit: number;
  where?: SQL;
}

/** The study's sessions with their link: all, oldest first; or a page, newest first. */
function selectSessions(db: Db, studyId: number, page?: SessionsPage) {
  const query = db
    .select({ coder: coderSessions, linkLabel: links.label, who: coders })
    .from(coderSessions)
    .innerJoin(links, eq(links.id, coderSessions.linkId))
    .innerJoin(coders, and(eq(coders.studyId, coderSessions.studyId), eq(coders.coder, coderSessions.coder)))
    .where(and(eq(coderSessions.studyId, studyId), page?.where, olderThan(coderSessions.id, page?.after)))
    .orderBy(page ? desc(coderSessions.id) : asc(coderSessions.id))
    .$dynamic();
  return page ? query.limit(page.limit) : query;
}

/**
 * `GET /sessions`: the study's coder sessions with their link, activity and
 * finished units: all of them (oldest first), or a page (newest first). The
 * progress is counted for the sessions listed only.
 */
export async function listCoderProgress(db: Db, studyId: number, page?: SessionsPage): Promise<CoderProgress[]> {
  const sessions = await selectSessions(db, studyId, page);
  // A page counts for its own sessions; the whole list for every session
  const only = page ? sessions.map((s) => s.coder.id) : undefined;
  const activity = new Map(
    (
      await db
        .select({ sessionId: a.sessionId, answers: count(), lastActive: max(a.updated) })
        .from(a)
        .where(and(given(studyId), answersOf(only)))
        .groupBy(a.sessionId)
    ).map((r) => [r.sessionId, r]),
  );
  const finished = await finishedPerLoop(db, studyId, only);
  const values = await coderValues(db, studyId, only);
  const items = await deployedItems(db, studyId);
  const testUnits = await testUnitProgress(db, studyId, items !== null, only);
  const rules = await accessRules(db, studyId);

  return sessions.map(({ coder: c, linkLabel, who }) => ({
    id: c.id,
    ...(c.email && signsIn(who.joinedBy) ? { email: c.email } : {}),
    coder: c.coder,
    linkId: c.linkId,
    linkLabel,
    researcher: c.researcher,
    started: c.created,
    lastActive: activity.get(c.id)?.lastActive ?? null,
    answers: activity.get(c.id)?.answers ?? 0,
    finished: finished.map(({ loop, title, perCoder }) => ({ loop, title, units: perCoder.get(c.id) ?? 0 })),
    testUnits: testUnits(c.id, c.assignments),
    variables: values.get(c.id) ?? {},
    conditionSources: c.conditionSources,
    joinedBy: who.joinedBy,
    blocked: who.blockedAt !== null,
    access: accessOf(rules, who.blockedAt !== null, c),
    ended: c.ended,
    firstCompleted: c.firstCompleted,
    deletionRequest: c.deletionRequest,
    session: c.session,
    display: c.display,
  }));
}

/** `GET /overview`: counts and the last 30 days of activity. */
export async function studyOverview(db: Db, studyId: number, now = new Date()): Promise<StudyOverview> {
  const dayAgo = new Date(now.getTime() - DAY_MS);
  const groups = (await listSetGroups(db, studyId)).map((g) => ({
    name: g.name,
    sets: g.sets.map((s) => ({ name: s.name, units: s.unitIds.length })),
  }));
  const [answers] = await db
    .select({
      total: count(),
      coders: countDistinct(a.sessionId),
      activeLastDay: sql<number>`count(DISTINCT ${a.sessionId}) FILTER (WHERE ${a.updated} >= ${dayAgo})`.mapWith(
        Number,
      ),
      last: max(a.updated),
    })
    .from(a)
    .where(given(studyId));

  const loops = (await finishedPerLoop(db, studyId)).map(({ loop, title, perCoder }) => ({
    loop,
    title,
    codings: [...perCoder.values()].reduce((sum, n) => sum + n, 0),
  }));

  return {
    units: await db.$count(units, and(eq(units.studyId, studyId), eq(units.inDraft, true))),
    groups,
    coders: {
      total: await db.$count(coderSessions, eq(coderSessions.studyId, studyId)),
      started: answers!.coders,
      activeLastDay: answers!.activeLastDay,
    },
    answers: answers!.total,
    codings: loops.reduce((sum, l) => sum + l.codings, 0),
    loops,
    lastActivity: answers!.last,
    activity: await activityPerDay(db, studyId, now),
  };
}

/** Answers given per day (UTC; by creation, including ones retired later), with empty days filled in. */
async function activityPerDay(db: Db, studyId: number, now: Date): Promise<StudyOverview["activity"]> {
  const days: string[] = [];
  for (let i = ACTIVITY_DAYS - 1; i >= 0; i--)
    days.push(new Date(now.getTime() - i * DAY_MS).toISOString().slice(0, 10));
  const day = sql<string>`to_char(${a.created} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`;
  const rows = await db
    .select({ day, answers: count(), coders: countDistinct(a.sessionId) })
    .from(a)
    .where(and(eq(a.studyId, studyId), eq(a.assigned, false), gte(a.created, new Date(`${days[0]}T00:00:00Z`))))
    .groupBy(day);
  const byDay = new Map(rows.map((r) => [r.day, r]));
  return days.map((day) => ({ day, answers: byDay.get(day)?.answers ?? 0, coders: byDay.get(day)?.coders ?? 0 }));
}

/**
 * Per coder id, the units their sessions answered (`coded`: they stay with
 * the coder when units are redistributed or moved), and the ones they were
 * sent but didn't answer (`served`).
 */
export function coderUnits(db: Db, studyId: number): Promise<{ coder: string; coded: number[]; served: number[] }[]> {
  return rows<{ coder: string; coded: number[]; served: number[] }>(
    db,
    sql`SELECT coder,
          coalesce(array_agg(unit_id ORDER BY unit_id) FILTER (WHERE coded), '{}') AS "coded",
          coalesce(array_agg(unit_id ORDER BY unit_id) FILTER (WHERE NOT coded), '{}') AS "served"
        FROM (
          SELECT s.coder, seen.unit_id, bool_or(seen.coded) AS coded
          FROM (
            SELECT session_id, unit_id, false AS coded FROM unit_serves WHERE study_id = ${studyId}
            UNION ALL
            SELECT session_id, unit_id, true AS coded FROM annotation_values
              WHERE study_id = ${studyId} AND unit_id IS NOT NULL AND retired_at IS NULL
          ) seen
          JOIN coder_sessions s ON s.id = seen.session_id
          WHERE s.coder IS NOT NULL
          GROUP BY s.coder, seen.unit_id
        ) per_unit
        GROUP BY coder
        ORDER BY coder`,
  );
}
