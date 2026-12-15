import {
  Assignment,
  CODER_SET,
  TEST_SET,
  TEST_SET_TYPES,
  type CoderUnitsChange,
  type DistributeWay,
  type SetGroupResponse,
  type TestSetType,
} from "@annotinder/contracts";

// A team's units as the researchers assign them, on the Coders page
// (docs/client.md §7, "Coders"; contracts assignUnits.ts): the draft's
// coder set as saved, the page's changes per coder on top of it (a draft
// of the page until Save), and what the page shows of it.

/** What the page reads: the draft's units and sets, the coders who sign in, what each coded, and the coders per unit. */
export interface AssignData {
  unitIds: readonly number[];
  groups: readonly SetGroupResponse[];
  /** The ids of the coders who sign in. */
  coders: readonly string[];
  /** Per coder id, the units they coded. */
  coded: ReadonlyMap<string, readonly number[]>;
  perUnit: number;
}

/** The page's changes: per coder id, units added (> 0) or taken away (< 0). */
export type AssignChanges = ReadonlyMap<string, number>;

const setsOf = (groups: readonly SetGroupResponse[], column: string) =>
  groups.find((g) => g.name === column)?.sets ?? [];

/** The draft's test units, per type. */
export function testUnitCounts(groups: readonly SetGroupResponse[]): Record<TestSetType, number> {
  const tests = setsOf(groups, TEST_SET);
  return Object.fromEntries(
    TEST_SET_TYPES.map((t) => [t, tests.find((s) => s.name === t)?.unitIds.length ?? 0]),
  ) as Record<TestSetType, number>;
}

/** The assignment as saved (seeded: the page's preview is the same on every render). */
export function savedAssignment(data: AssignData): Assignment {
  const tests = new Set(setsOf(data.groups, TEST_SET).flatMap((s) => s.unitIds));
  const sets = new Map(setsOf(data.groups, CODER_SET).map((s) => [s.name, s.unitIds]));
  return new Assignment({
    units: data.unitIds.filter((id) => !tests.has(id)),
    sets: new Map(data.coders.map((c) => [c, sets.get(c) ?? []])),
    coded: data.coded,
    perUnit: data.perUnit,
    seed: 1,
  });
}

/** The changes as the server takes them (`CoderUnitsAssign.changes`). */
export const changeList = (changes: AssignChanges): CoderUnitsChange[] =>
  [...changes].filter(([, units]) => units !== 0).map(([coder, units]) => ({ coder, units }));

/** The assignment with the page's changes: what saving would make of it. */
export function assignmentWith(data: AssignData, changes: AssignChanges): Assignment {
  const assignment = savedAssignment(data);
  assignment.apply(changeList(changes));
  return assignment;
}

/** One coder's change added to the others: a change back to 0 is no change. */
export function withChange(changes: AssignChanges, coder: string, by: number): Map<string, number> {
  const next = new Map(changes);
  const units = (next.get(coder) ?? 0) + by;
  if (units === 0) next.delete(coder);
  else next.set(coder, units);
  return next;
}

/** "Distribute units over these coders": the changes with every unit that can still take a coder added, the way chosen. */
export function distributed(
  data: AssignData,
  changes: AssignChanges,
  coders: readonly string[],
  way: DistributeWay,
): Map<string, number> {
  let next = new Map(changes);
  for (const [coder, units] of assignmentWith(data, changes).distribute(coders, way))
    if (units > 0) next = withChange(next, coder, units);
  return next;
}

/** A change as the coders table shows it, under the number: "+3", "−2". */
export const changeText = (units: number): string => (units > 0 ? `+${units}` : `−${-units}`);
