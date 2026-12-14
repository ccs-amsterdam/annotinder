import type { VariableValue } from "@annotinder/contracts";
import { and, asc, eq, inArray, isNotNull, isNull, min, sql } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { annotationValues as a, coderSessions } from "../db/schema/index.js";
import type { Finished, FinishedRequest } from "../runtime/types.js";
import { coderValues } from "./coders.js";

/**
 * What coders finished, per group of variables (usually a unit loop's
 * questions): the (unit, coder) pairs where *every* variable has a live
 * value, oldest first. Coder-level groups: the coders that have all of them.
 * Only filters; which variables make up a loop is the runtime's business
 * (it reads the design).
 *
 * Used by the runtime (runtime/store.ts) and when deploying (to warn about
 * loops that gained questions).
 */
export async function listFinished(db: Db, studyId: number, request: FinishedRequest): Promise<Finished[]> {
  const result: Finished[] = [];
  /** Live unit answers to these variables, of the coder (or all coders). */
  const liveAnswers = (variables: string[]) =>
    and(
      eq(a.studyId, studyId),
      isNotNull(a.unitId),
      isNull(a.retiredAt),
      inArray(a.variable, variables),
      request.sessionId === undefined ? undefined : eq(a.sessionId, request.sessionId),
    );

  for (const group of request.loops) {
    if (group.level === "coder") {
      result.push(...(await listFinishedCoders(db, studyId, group, request.sessionId)));
      continue;
    }
    const variables = [...new Set(group.variables)];
    const created = min(a.created);
    const finished = await db
      .select({ unitId: sql<number>`${a.unitId}`, sessionId: a.sessionId, created: created.mapWith(a.created) })
      .from(a)
      .where(liveAnswers(variables))
      .groupBy(a.unitId, a.sessionId)
      .having(sql`count(*) = ${variables.length}`)
      .orderBy(asc(created), asc(a.unitId));

    for (const row of finished) {
      result.push({
        loop: group.loop,
        unitId: row.unitId,
        sessionId: row.sessionId,
        created: row.created!,
      });
    }
  }
  return result;
}

/** Coder-level groups: the coders whose answer rows without a unit include all of the group's variables. */
async function listFinishedCoders(
  db: Db,
  studyId: number,
  group: FinishedRequest["loops"][number],
  sessionId: number | undefined,
): Promise<Finished[]> {
  const rows = await db
    .select({ id: coderSessions.id, created: coderSessions.created })
    .from(coderSessions)
    .where(
      and(eq(coderSessions.studyId, studyId), sessionId === undefined ? undefined : eq(coderSessions.id, sessionId)),
    )
    .orderBy(asc(coderSessions.id));
  const values = await coderValues(db, studyId, sessionId);
  const result: Finished[] = [];
  for (const coder of rows) {
    const answers = values.get(coder.id) ?? {};
    if (!group.variables.every((v) => Object.hasOwn(answers, v))) continue;
    result.push({
      loop: group.loop,
      unitId: null,
      sessionId: coder.id,
      created: coder.created,
    });
  }
  return result;
}
