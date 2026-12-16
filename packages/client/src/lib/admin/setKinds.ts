import {
  isRoleColumn,
  TEST_SET,
  type RoleColumn,
  type SetGroupResponse,
  type TestSetType,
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
const ROLE_INFO: Record<RoleColumn, string> = {
  coder_set: "Who codes which units: per unit the ids of its coders (coders who sign in, made on the Coders page).",
  part_set: "Parts of the study, e.g. pre and post: a unit block shows one part.",
  test_set: "Test units: overlap (units everyone codes), practice (with feedback) and check (checked silently).",
};

/** A crowd's group sets: the set columns without a role. */
export const groupSetsOf = (groups: readonly SetGroupResponse[]) => groups.filter((g) => !isRoleColumn(g.name));

/** The names of a crowd's group sets. */
export const groupSetNames = (groups: readonly SetGroupResponse[]) => groupSetsOf(groups).map((g) => g.name);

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
  check: "Check units: with known right answers, coders are checked on them without noticing.",
};

export const TEST_LABELS: Record<TestSetType, string> = {
  overlap: "Units everyone codes",
  practice: "Practice units",
  check: "Check units",
};

/**
 * The units without a value in a set column (the dividing dialog's
 * "The units without a value"):
 * those with no value in it that aren't test units (in no test set).
 */
export function unitsWithoutValue(unitIds: number[], groups: SetGroupResponse[], column: string): number[] {
  const has = new Set(
    [column, TEST_SET].flatMap((name) => groups.find((g) => g.name === name)?.sets.flatMap((s) => s.unitIds) ?? []),
  );
  return unitIds.filter((id) => !has.has(id));
}
