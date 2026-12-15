import {
  addToSets,
  CODER_SET,
  distributeUnits,
  isRoleColumn,
  TEST_SET,
  type RoleColumn,
  type SetGroupResponse,
  type TestSetType,
  type UnitSet,
} from "@annotinder/contracts";

// The units' set columns: those with a role and a crowd's group sets
// (docs/architecture.md §6): how the researcher UI names them and
// explains what they do.

/** The role columns as people read them. */
export const ROLE_LABELS: Record<RoleColumn, string> = {
  coder_set: "Coder set",
  part_set: "Part set",
  test_set: "Test set",
};

/** What each role column does, for a tooltip. */
export const ROLE_INFO: Record<RoleColumn, string> = {
  coder_set: "Who codes which units: per unit the ids of its coders (coders who sign in, made on the Coders page).",
  part_set: "Parts of the study, e.g. pre and post: a unit block shows one part.",
  test_set: "Test units: overlap (units everyone codes), practice (with feedback) and gold (checked silently).",
};

/** A column's label: its role's, or its name. */
export const roleLabel = (name: string) => (isRoleColumn(name) ? ROLE_LABELS[name] : name);

/** A set column's label: its role's, or a group set's with its name. */
export const setColumnLabel = (name: string) => (isRoleColumn(name) ? ROLE_LABELS[name] : `Group set ${name}`);

/** What a set column does, for a tooltip. */
export const columnInfo = (name: string) =>
  isRoleColumn(name)
    ? ROLE_INFO[name]
    : "A group set: each coder gets one of its groups (on the Coders page), and the units of their group or of no group.";

/** The test sets (`test_set` values): what each does, for a tooltip. */
export const TEST_SET_INFO: Record<TestSetType, string> = {
  overlap: "Units everyone codes: every coder gets them, e.g. to compare coders' answers.",
  practice: "Practice units: coded first, with feedback from the right answers.",
  gold: "Gold units: with known right answers, coders are checked on them without noticing.",
};

/** Drawn test units as the test set's sets: practice units in the order drawn (`practice#1`, ...). */
export const testSetsOf = (testUnits: { name: TestSetType; units: number[] }[]) =>
  testUnits.map((s) => ({ name: s.name, unitIds: s.units, ordered: s.name === "practice" }));

export const TEST_LABELS: Record<TestSetType, string> = {
  overlap: "Units everyone codes",
  practice: "Practice units",
  gold: "Gold units",
};

/**
 * The units "Assign units without a value" gives a set column a value:
 * those with no value in it that aren't test units (in no test set).
 */
export function unitsWithoutValue(unitIds: number[], groups: SetGroupResponse[], column: string): number[] {
  const has = new Set(
    [column, TEST_SET].flatMap((name) => groups.find((g) => g.name === name)?.sets.flatMap((s) => s.unitIds) ?? []),
  );
  return unitIds.filter((id) => !has.has(id));
}

/**
 * A set column with `units` (units without a value) added and every current
 * assignment kept, shuffled (seeded). A coder set gives each to `perUnit`
 * coders, those with the fewest units first (`distributeUnits` keeping
 * the coders' units); other columns spread them evenly over their values
 * (`addToSets`). New units go at the end of ordered sets.
 */
export function assignWithoutValue(
  column: string,
  sets: UnitSet[],
  units: number[],
  options: { perUnit?: number; seed?: number } = {},
): UnitSet[] {
  if (column !== CODER_SET) return addToSets(sets, units, "distribute", options.seed);
  const coders = sets.map((s) => s.name);
  const given = distributeUnits([...sets.flatMap((s) => s.unitIds), ...units], coders, {
    perUnit: options.perUnit,
    seed: options.seed,
    keep: new Map(sets.map((s) => [s.name, s.unitIds])),
  }).sets;
  // Only the new units: units with fewer coders than `perUnit` keep theirs
  const added = new Set(units);
  return sets.map((s, i) => ({ ...s, unitIds: [...s.unitIds, ...given[i].units.filter((id) => added.has(id))] }));
}
