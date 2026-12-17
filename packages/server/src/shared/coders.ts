import { and, asc, eq, isNull, sql } from "drizzle-orm";
import {
  coderAccess,
  finishDeadline,
  own,
  reopenOf,
  signsIn,
  type CoderAccess,
  type DeletionRequest,
  type SessionEnd,
  type TimeToFinish,
  type VariableValue,
} from "@annotinder/contracts";
import type { Coder, CoderValue, CoderValuesWrite } from "../runtime/types.js";
import type { Db } from "../db/index.js";
import { anyOf } from "../db/sql.js";
import { annotationValues as a, coderSessions, coders, deployments, studies } from "../db/schema/index.js";

/** A row of `coder_sessions`: one coder's session in a study. */
export type SessionRow = typeof coderSessions.$inferSelect;

/** What a session's coder says of how the runtime treats them (`coders`). */
export type CoderStanding = Pick<
  typeof coders.$inferSelect,
  "joinedBy" | "blockedAt" | "blockMessage" | "email" | "maxUnits"
>;

/** What a team's coder without an email address is told: they join with a claim link. */
const NO_EMAIL_MESSAGE =
  "You sign in to this study with an account the researchers haven't linked yet: ask them for your claim link";

/**
 * A coder as the runtime sees it: no identifying data, except the email the
 * coder signed in with. A team's coder without an email address (linked to
 * no login) can't continue (as if blocked) until they used their claim link.
 */
export function toCoder(row: SessionRow, who: CoderStanding): Coder {
  const noEmail = signsIn(who.joinedBy) && who.email === null;
  return {
    sessionId: row.id,
    joinedBy: who.joinedBy,
    blocked: who.blockedAt !== null || noEmail,
    blockMessage: noEmail && who.blockedAt === null ? NO_EMAIL_MESSAGE : who.blockMessage,
    assignments: row.assignments ?? {},
    ended: row.ended,
    started: row.created,
    firstCompleted: row.firstCompleted,
    deletionRequest: row.deletionRequest,
    session: row.session,
    linkId: row.linkId,
    email: row.email,
    knownUnits: row.knownUnits,
    maxUnits: who.maxUnits,
  };
}

/**
 * What a coder's access depends on besides their own session: the study's
 * reopen time, its time to finish, and whether it is paused.
 */
export interface AccessRules extends TimeToFinish {
  reopenMinutes: number | null;
  paused: boolean;
}

/** The study's `AccessRules`: a study that isn't deployed isn't paused. */
export async function accessRules(db: Db, studyId: number): Promise<AccessRules> {
  const [found] = await db
    .select({
      reopenMinutes: studies.reopenMinutes,
      finishMinutes: studies.finishMinutes,
      finishBy: studies.finishBy,
      active: deployments.active,
    })
    .from(studies)
    .leftJoin(deployments, eq(deployments.studyId, studies.id))
    .where(eq(studies.id, studyId));
  return {
    reopenMinutes: found?.reopenMinutes ?? null,
    finishMinutes: found?.finishMinutes ?? null,
    finishBy: found?.finishBy ?? null,
    paused: found?.active === false,
  };
}

/** A coder's (latest) session, as their access needs it; `created`: when it started. */
interface AccessSession {
  ended: SessionEnd | null;
  deletionRequest: DeletionRequest | null;
  created: Date | string;
  firstCompleted: Date | string | null;
}

/** Where a coder stands (contracts `coderAccess`), by their (latest) session: null for a coder without one. */
export function accessOf(rules: AccessRules, blocked: boolean, session: AccessSession | null): CoderAccess {
  const now = Date.now();
  const ended = session?.ended ?? null;
  const deadline = session ? finishDeadline(new Date(session.created), rules) : null;
  const canReopen = session !== null && reopenOf(session, rules.reopenMinutes, now, deadline) !== null;
  return coderAccess({
    blocked,
    ended,
    canReopen,
    paused: rules.paused,
    pastDeadline: deadline !== null && deadline.getTime() <= now,
    completedOnce: session?.firstCompleted != null,
  });
}

/** A coder's live coder-level answers: without a unit, not retired. */
const liveCoderLevel = (studyId: number) => and(eq(a.studyId, studyId), isNull(a.unitId), isNull(a.retiredAt));

/** Answers of a session, or of these sessions; `undefined`: of every session. */
function ofSessions(sessions: number | readonly number[] | undefined) {
  if (sessions === undefined) return undefined;
  return typeof sessions === "number" ? eq(a.sessionId, sessions) : anyOf(a.sessionId, sessions);
}

/** Coder-level values (answers outside unit loops, and assigned values): the live answer rows without a unit, per coder. */
export async function coderValues(
  db: Db,
  studyId: number,
  sessions?: number | readonly number[],
): Promise<Map<number, Record<string, VariableValue>>> {
  const rows = await db
    .select({ sessionId: a.sessionId, variable: a.variable, value: a.value })
    .from(a)
    .where(and(liveCoderLevel(studyId), ofSessions(sessions)))
    .orderBy(asc(a.id));
  const byCoder = new Map<number, Record<string, VariableValue>>();
  for (const row of rows) {
    let values = byCoder.get(row.sessionId);
    if (!values) byCoder.set(row.sessionId, (values = {}));
    values[row.variable] = row.value;
  }
  return byCoder;
}

/** One coder's live coder-level answers, with whether they can still change. */
export async function coderAnswers(db: Db, studyId: number, sessionId: number): Promise<Record<string, CoderValue>> {
  const rows = await db
    .select({ variable: a.variable, value: a.value, assigned: a.assigned, frozen: a.frozen })
    .from(a)
    .where(and(liveCoderLevel(studyId), eq(a.sessionId, sessionId)));
  return Object.fromEntries(rows.map(({ variable, ...rest }) => [variable, rest]));
}

/**
 * Writes coder-level values: a row each, without a unit (`assigned`: by the
 * server, not answered), with their timings (`CoderValuesWrite.timings`).
 * Assigned and frozen answers are left as they are.
 */
export async function putCoderValues(db: Db, studyId: number, write: CoderValuesWrite): Promise<void> {
  const timing = (variable: string) => own(write.timings, variable) ?? null;
  for (const [variable, value] of Object.entries(write.values)) {
    await db
      .insert(a)
      .values({
        studyId,
        sessionId: write.sessionId,
        variable,
        value,
        designVersionId: write.designVersionId,
        deviceId: write.deviceId ?? null,
        assigned: write.assigned ?? false,
        timing: timing(variable),
        created: sql`now()`,
        updated: sql`now()`,
      })
      .onConflictDoUpdate({
        // The live coder-level answer (the partial unique index annotation_values_coder_live)
        target: [a.sessionId, a.variable],
        targetWhere: and(isNull(a.retiredAt), isNull(a.unitId)),
        set: {
          value: sql`excluded.value`,
          designVersionId: sql`excluded.design_version_id`,
          deviceId: sql`excluded.device_id`,
          timing: sql`excluded.timing`,
          updated: sql`excluded.updated`,
        },
        setWhere: sql`NOT ${a.assigned} AND NOT ${a.frozen}`,
      });
  }
  for (const variable of Object.keys(write.timings ?? {})) {
    if (Object.hasOwn(write.values, variable)) continue;
    await db
      .update(a)
      .set({ timing: timing(variable) })
      .where(
        and(liveCoderLevel(studyId), eq(a.sessionId, write.sessionId), eq(a.variable, variable), eq(a.assigned, false)),
      );
  }
}
