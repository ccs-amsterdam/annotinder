import {
  DEFAULT_PLACEMENT,
  PART_SET,
  TEST_SET,
  TEST_SET_TYPES,
  type LoopUnits,
  type SetGroupResponse,
  type TestSetType,
} from "@annotinder/contracts";

// The kinds of units a unit block can show (docs/architecture.md §6.2):
// normal units, and the test units of `test_set` (overlap: units everyone
// codes, practice, check). The units section lists the kinds there are, and
// the tree's summary those a block shows.

export type UnitKind = "normal" | TestSetType;

export const UNIT_KINDS: readonly UnitKind[] = ["normal", ...TEST_SET_TYPES];

/** What the study's units are, as the editor needs it: how many, and their role columns. */
export interface StudyUnits {
  count: number;
  groups: readonly SetGroupResponse[];
}

const unitIdsOf = (groups: readonly SetGroupResponse[], column: string, set?: string): Set<number> =>
  new Set(
    (groups.find((g) => g.name === column)?.sets ?? [])
      .filter((s) => set === undefined || s.name === set)
      .flatMap((s) => s.unitIds),
  );

/**
 * How many units of each kind a block can show: with a part, the normal
 * units of that part, and the test units of that part or of none.
 */
export function unitKindCounts(units: StudyUnits, part?: string): Record<UnitKind, number> {
  const tests = unitIdsOf(units.groups, TEST_SET);
  const inPart = part === undefined ? null : unitIdsOf(units.groups, PART_SET, part);
  const withPart = unitIdsOf(units.groups, PART_SET);
  const testCount = (kind: TestSetType) =>
    [...unitIdsOf(units.groups, TEST_SET, kind)].filter((id) => !inPart || inPart.has(id) || !withPart.has(id)).length;
  const normal = inPart ? [...inPart].filter((id) => !tests.has(id)).length : units.count - tests.size;
  return { normal, overlap: testCount("overlap"), practice: testCount("practice"), check: testCount("check") };
}

/** Whether a block's settings include a kind of unit (normal: `coding`; a test kind: not left out). */
export function includesKind(settings: LoopUnits, kind: UnitKind): boolean {
  if (kind === "normal") return settings.coding !== false;
  return (settings[kind] ?? DEFAULT_PLACEMENT[kind]) !== "ignore";
}

/** The settings with a kind of unit included or not (a test kind included: where it goes by default). */
export function withKind(settings: LoopUnits, kind: UnitKind, included: boolean): LoopUnits {
  const next: LoopUnits = { ...settings };
  if (kind === "normal") {
    if (included) delete next.coding;
    else next.coding = false;
  } else if (included) delete next[kind];
  else next[kind] = "ignore";
  return next;
}

/** The kinds a block shows: those there are and it includes. */
export function shownKinds(settings: LoopUnits, counts: Record<UnitKind, number>): UnitKind[] {
  return UNIT_KINDS.filter((kind) => counts[kind] > 0 && includesKind(settings, kind));
}

/** Kinds in words: "Normal and overlap units", "Normal, practice and check units". */
export function kindsText(kinds: readonly UnitKind[]): string {
  if (kinds.length === 0) return "No units";
  const words = kinds.length === 1 ? kinds[0]! : `${kinds.slice(0, -1).join(", ")} and ${kinds.at(-1)}`;
  return `${words.charAt(0).toUpperCase()}${words.slice(1)} units`;
}
