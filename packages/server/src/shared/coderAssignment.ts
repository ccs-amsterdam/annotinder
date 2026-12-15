import {
  Assignment,
  CODER_SET,
  TEST_SET,
  ownCodersPerUnit,
  type CoderUnitsAssign,
  type DistributionWrite,
  type SetGroupResponse,
} from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { lockUnits } from "../db/locks.js";
import { draftDistribution, putDistribution } from "./distribution.js";
import { HttpError } from "./http.js";
import { coderUnits } from "./progress.js";
import { listSetGroups, putSetGroup } from "./sets.js";
import { whoCodes } from "./studies.js";
import { signInCoders } from "./studyCoders.js";
import { unitIds } from "./units.js";

// A team's units as the researchers assign them (contracts assignUnits.ts):
// the per-coder changes of the Coders page, applied to the draft's coder
// set, and what switching between assigning and dividing does to it.

/** The units of a column of the draft's sets. */
const columnSets = (groups: readonly SetGroupResponse[], column: string) =>
  groups.find((g) => g.name === column)?.sets ?? [];

/** The draft's sets, and the units coders can be assigned: the draft's units that aren't test units. */
async function draftUnits(db: Db, studyId: number) {
  const groups = await listSetGroups(db, studyId);
  const tests = new Set(columnSets(groups, TEST_SET).flatMap((s) => s.unitIds));
  return { groups, units: (await unitIds(db, studyId, false)).filter((id) => !tests.has(id)) };
}

/** Per coder, the units they coded. */
async function codedUnits(db: Db, studyId: number): Promise<Map<string, number[]>> {
  return new Map((await coderUnits(db, studyId)).map((c) => [c.coder, c.coded]));
}

/** What the draft's coder set holds now, for the coders who sign in, with the units each coded. */
async function draftAssignment(db: Db, studyId: number, perUnit: number): Promise<Assignment> {
  const { groups, units } = await draftUnits(db, studyId);
  const sets = new Map(columnSets(groups, CODER_SET).map((s) => [s.name, s.unitIds]));
  const coders = await signInCoders(db, studyId);
  return new Assignment({
    units,
    sets: new Map(coders.map((c) => [c.coder, sets.get(c.coder) ?? []])),
    coded: await codedUnits(db, studyId),
    perUnit,
    seed: Math.floor(Math.random() * 1_000_000),
  });
}

/** Writes the coder set: the coders with units (a coder without any has no set: not assigned yet). */
function putCoderSets(db: Db, studyId: number, sets: readonly { name: string; unitIds: number[] }[]): Promise<void> {
  const kept = sets.filter((s) => s.unitIds.length > 0).map((s) => ({ ...s, ordered: false }));
  return putSetGroup(db, studyId, CODER_SET, kept);
}

/**
 * Applies the Coders page's changes (contracts `CoderUnitsAssign`) to the
 * draft's coder set, all or nothing: 409 when the draft doesn't say the
 * researchers assign the units, or when a change doesn't fit (not enough
 * units can go to a coder, or they have fewer uncoded units). Run it in a
 * transaction.
 */
export async function assignCoderUnits(db: Db, studyId: number, { changes }: CoderUnitsAssign): Promise<void> {
  await lockUnits(db, studyId, "write");
  const distribution = await draftDistribution(db, studyId);
  if (distribution.mode !== "own")
    throw new HttpError(409, "Units are divided automatically: choose “I assign them” first", "not_assigning");
  const assignment = await draftAssignment(db, studyId, ownCodersPerUnit(distribution));
  const known = new Set(assignment.coders);
  const unknown = [...new Set(changes.map((c) => c.coder).filter((c) => !known.has(c)))];
  if (unknown.length > 0)
    throw new HttpError(404, `Not coders of this study who sign in: ${unknown.slice(0, 10).join(", ")}`);
  const short = assignment.apply(changes);
  if (short.length > 0)
    throw new HttpError(
      409,
      `These changes don't fit the units (each unit at most ${assignment.perUnit} coders; only uncoded units go): ${short.slice(0, 10).join(", ")}`,
      "assignment_short",
    );
  await putCoderSets(db, studyId, assignment.coderSets());
}

/**
 * Each coder who signs in gets only the units they coded (test units
 * aside), as the draft's coder set: where the study has one, or a coder
 * coded units.
 */
async function keepCodedUnits(db: Db, studyId: number): Promise<void> {
  const { groups, units } = await draftUnits(db, studyId);
  const assignable = new Set(units);
  const coded = await codedUnits(db, studyId);
  const sets = (await signInCoders(db, studyId)).map((c) => ({
    name: c.coder,
    unitIds: (coded.get(c.coder) ?? []).filter((id) => assignable.has(id)),
  }));
  const hasSet = groups.some((g) => g.name === CODER_SET);
  if (hasSet || sets.some((s) => s.unitIds.length > 0)) await putCoderSets(db, studyId, sets);
}

/**
 * Saves the draft distribution. A team switching between "I assign them"
 * and "Automatically divide units" (either way) leaves each coder only the
 * units they coded: switching to dividing gives the rest back, switching to
 * assigning starts from what each coded. Run it in a transaction.
 */
export async function saveDistribution(db: Db, studyId: number, write: DistributionWrite): Promise<void> {
  await lockUnits(db, studyId, "write");
  const { kind } = await whoCodes(db, studyId);
  const before = (await draftDistribution(db, studyId)).mode;
  await putDistribution(db, studyId, write, kind);
  const after = write.distribution.mode;
  if (kind === "team" && before !== after) await keepCodedUnits(db, studyId);
}

/** The draft's test units. */
const testUnitIds = (groups: readonly SetGroupResponse[]) =>
  new Set(columnSets(groups, TEST_SET).flatMap((s) => s.unitIds));

/**
 * Changes the draft's test units (`change`: writes or deletes `test_set`).
 * Test units that become normal units keep their coders: in a team whose
 * researchers assign the units, each coder who coded one gets it in their
 * coder set, also past the coders per unit. Run it in a transaction.
 */
export async function changeTestUnits<T>(db: Db, studyId: number, change: () => Promise<T>): Promise<T> {
  await lockUnits(db, studyId, "write");
  const before = testUnitIds(await listSetGroups(db, studyId));
  const result = await change();
  await keepCoders(db, studyId, before);
  return result;
}

/** In a team whose researchers assign the units: the units of `before` that aren't test units any more go to the coders who coded them. */
async function keepCoders(db: Db, studyId: number, before: ReadonlySet<number>): Promise<void> {
  const { kind } = await whoCodes(db, studyId);
  if (kind !== "team" || (await draftDistribution(db, studyId)).mode !== "own") return;
  const groups = await listSetGroups(db, studyId);
  const after = testUnitIds(groups);
  const normal = [...before].filter((id) => !after.has(id));
  if (normal.length === 0) return;
  const coded = await codedUnits(db, studyId);
  const sets = new Map(columnSets(groups, CODER_SET).map((s) => [s.name, s.unitIds]));
  const kept = (await signInCoders(db, studyId)).map(({ coder }) => {
    const mine = sets.get(coder) ?? [];
    const theirs = new Set(coded.get(coder) ?? []);
    return { name: coder, unitIds: [...mine, ...normal.filter((id) => theirs.has(id) && !mine.includes(id))] };
  });
  await putCoderSets(db, studyId, kept);
}
