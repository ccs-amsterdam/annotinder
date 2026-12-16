import {
  type UnitData,
  TEST_SET,
  parseAnswerKey,
  type CoderUnitResponse,
  type TestSetType,
  type VariableValue,
  own,
} from "@annotinder/contracts";
import { HttpError } from "../shared/http.js";
import type { Store } from "./store.js";
import type { Coder, Unit } from "./types.js";
import { type Deployed } from "./deployed.js";
import { routeOf, routeUnits, testUnits, type Route } from "./shares.js";
import { closed } from "./sessionEnd.js";
import { drawUnitConditions } from "./experiments.js";
import type { LoopInfo } from "./designItems.js";

// A unit as a coder gets it.

/**
 * A unit the coder already worked on in a loop (has answers for, or holds
 * a lease on), so a resumed session can navigate back to it.
 */
export async function loopUnit(
  d: Deployed,
  coder: Coder,
  loopName: string,
  unitId: number,
): Promise<CoderUnitResponse> {
  if (closed(d, coder)) throw new HttpError(409, "This session has ended", "session_closed");
  if (!d.loops.has(loopName)) throw new HttpError(404, `No unit loop '${loopName}'`);
  const route = routeOf(d, coder, d.loops.get(loopName)!);
  const [answers, leases, coded] = await Promise.all([
    d.store.unitAnswers(coder.sessionId, unitId),
    d.store.listLeases({ sessionId: coder.sessionId }),
    d.store.listCodings({ loops: [loopName], sessionId: coder.sessionId }),
  ]);
  const answered = Object.keys(answers).length > 0;
  const held = leases.some((l) => l.loop === loopName && l.unitId === unitId);
  // A unit the coder coded here stays theirs, also if the units were divided differently since
  const codedHere = coded.some((c) => c.unitId === unitId);
  // Only units the coder has worked on (or holds): no peeking ahead.
  if (!(routeUnits(route).has(unitId) || codedHere) || !(answered || held))
    throw new HttpError(404, "This unit is not part of your session");
  const unit = (await getUnits(d, [unitId])).get(unitId);
  if (!unit) throw new HttpError(404, "Unit not found");
  return serveUnit(d, coder, d.loops.get(loopName)!, route, unit, answers);
}

/**
 * Hands a unit to the coder in a loop: records the version shown
 * (`markServed`), draws the loop's Random groups for it, and returns it as
 * the coder gets it.
 */
export async function serveUnit(
  d: Deployed,
  coder: Coder,
  info: LoopInfo,
  route: Route | null,
  unit: Unit,
  answers: Record<string, VariableValue>,
): Promise<CoderUnitResponse> {
  const shown = await markServed(d, coder.sessionId, unit, route);
  const drawn = await drawUnitConditions(d, coder, info, { id: unit.id, versionId: shown.versionId }, answers);
  return coderUnit(d, route, unit, shown.data, drawn);
}

/**
 * A unit as the coder gets it. `$unit.test_set` is the test set the loop
 * places it in (null for a coding unit): sent when the design uses it, and
 * always on practice units (instructions can open on them). A practice unit
 * comes with its checks: the right answers of the loop's practice questions
 * (the cells of their answer columns) and their message templates, checked
 * in the browser (docs/architecture.md §6.2). Check units' right answers
 * never leave the server. A test unit says it ignores stop items.
 */
function coderUnit(
  d: Deployed,
  route: Route | null,
  unit: { id: number; externalId: string; data: UnitData },
  shown: UnitData,
  answers: Record<string, VariableValue>,
): CoderUnitResponse {
  const testSet = testSetOf(route, unit.id);
  // A test unit: stop items don't apply (said only where the design has some)
  const stops = testSet !== null && [...d.loops.values()].some((l) => l.stops.length > 0);
  const base = {
    id: unit.id,
    externalId: unit.externalId,
    variables: answers,
    ...(stops ? { ignoresStops: true as const } : {}),
  };
  const data = testSet === "practice" || d.shownFields.includes(TEST_SET) ? { ...shown, test_set: testSet } : shown;
  if (!route || testSet !== "practice") return { ...base, data };
  const practice = route.units.practice;
  const questions: NonNullable<CoderUnitResponse["practice"]>["questions"] = {};
  for (const { question, answer, message } of practice?.questions ?? []) {
    const key = String(own(unit.data, answer) ?? "").trim();
    if (!parseAnswerKey(key)) continue;
    questions[question] = { key, ...(message ? { message } : {}) };
  }
  const checks =
    Object.keys(questions).length > 0
      ? {
          practice: {
            retry: practice?.retry ?? true,
            ...(practice?.message ? { message: practice.message } : {}),
            questions,
          },
        }
      : {};
  return { ...base, data, ...checks };
}

/**
 * A unit as coders see it under this design (docs/architecture.md
 * §8.4): only the fields it uses (`shownUnitFields`), and the deployed
 * unit version (answers point to it). `$unit.id` is the unit's id, unless
 * the units have a field called id.
 */
export function shownVersion(d: Deployed, unit: Unit): { data: UnitData; versionId: number } {
  const data: UnitData = Object.fromEntries(
    d.shownFields.filter((f) => Object.hasOwn(unit.data, f)).map((f) => [f, unit.data[f]]),
  );
  if (d.shownFields.includes("id") && !Object.hasOwn(unit.data, "id")) data.id = unit.externalId;
  return { data, versionId: unit.versionId };
}

/** The test set the route places a unit in; null for a coding unit. */
function testSetOf(route: Route | null, unitId: number): TestSetType | null {
  return (route && testUnits(route).find((s) => s.units.includes(unitId))?.type) ?? null;
}

/** Records which version of a unit the coder was shown, and (the first time) what the unit is to them; returns it. */
async function markServed(
  d: Deployed,
  sessionId: number,
  unit: Unit,
  route: Route | null,
): Promise<{ data: UnitData; versionId: number }> {
  const shown = shownVersion(d, unit);
  await d.store.recordServe(sessionId, unit.id, shown.versionId, testSetOf(route, unit.id) ?? "none");
  return shown;
}

export async function getUnits(d: Deployed, ids: number[], store: Store = d.store): Promise<Map<number, Unit>> {
  return new Map((await store.getUnits(ids, d.spec.liveUnits)).map((unit) => [unit.id, unit]));
}
