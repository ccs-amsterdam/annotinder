import {
  CODER_SET,
  TEST_SET,
  TEST_SET_TYPES,
  distributeUnits,
  seededShuffle,
  type SetGroupResponse,
  type TestSetType,
  type UnitSet,
} from "@annotinder/contracts";
import { testSetsOf, unitsWithoutValue } from "./setKinds";

// The units' coder set from the "A set per coder" form (docs/client.md §7,
// "Coders"): the coders, how many coders per unit, the test units, and how
// many units stay without a coder. Units a coder coded stay theirs; the
// rest is divided anew.

/** What the form works with: the units, the draft's role columns, and what coders already coded. */
export interface CoderSetInput {
  unitIds: number[];
  groups: readonly SetGroupResponse[];
  /** Per coder id, the units they coded. */
  coded: ReadonlyMap<string, readonly number[]>;
}

/** The form's numbers. */
export interface CoderSetChoices {
  perUnit: number;
  /** The current test units stay as they are. */
  keepTests: boolean;
  /** Without `keepTests`: this many test units of each type, adding or removing units at random. */
  testCounts: Record<TestSetType, number>;
  /** Units that get no coder. */
  leaveOpen: number;
  seed: number;
}

/** What saving writes: the coder set, and the test set when it changed (`[]`: none any more). */
export interface CoderSetPlan {
  sets: UnitSet[];
  testSets: UnitSet[] | null;
  /** Unit assignments kept because a coder coded the unit. */
  kept: number;
  /** Units left without a coder. */
  open: number;
}

const groupSets = (groups: readonly SetGroupResponse[], name: string) => groups.find((g) => g.name === name)?.sets;

/** The draft's test units per type. */
function currentTests(groups: readonly SetGroupResponse[]): Record<TestSetType, number[]> {
  const tests = groupSets(groups, TEST_SET) ?? [];
  return Object.fromEntries(TEST_SET_TYPES.map((t) => [t, tests.find((s) => s.name === t)?.unitIds ?? []])) as Record<
    TestSetType,
    number[]
  >;
}

/** How many test units of each type the draft has. */
export function currentTestCounts(groups: readonly SetGroupResponse[]): Record<TestSetType, number> {
  const tests = currentTests(groups);
  return Object.fromEntries(TEST_SET_TYPES.map((t) => [t, tests[t].length])) as Record<TestSetType, number>;
}

/** The units that have no coder and aren't test units. */
export const unitsWithoutCoder = (input: CoderSetInput): number[] =>
  unitsWithoutValue(input.unitIds, [...input.groups], CODER_SET);

/** The most coders a unit of the draft's coder set has (1 without one). */
export function currentPerUnit(groups: readonly SetGroupResponse[]): number {
  const count = new Map<number, number>();
  for (const set of groupSets(groups, CODER_SET) ?? [])
    for (const unit of set.unitIds) count.set(unit, (count.get(unit) ?? 0) + 1);
  return Math.max(1, ...count.values());
}

/** The form's numbers when it opens: those of the draft. */
export function initialChoices(input: CoderSetInput): CoderSetChoices {
  const hasSet = groupSets(input.groups, CODER_SET) !== undefined;
  return {
    perUnit: currentPerUnit(input.groups),
    keepTests: true,
    testCounts: currentTestCounts(input.groups),
    leaveOpen: hasSet ? unitsWithoutCoder(input).length : 0,
    seed: Math.floor(Math.random() * 1_000_000),
  };
}

/** The units these coders coded, for those who coded any. */
export function codedBy(input: CoderSetInput, coders: readonly string[]): Map<string, readonly number[]> {
  return new Map(coders.flatMap((c) => (input.coded.get(c)?.length ? [[c, input.coded.get(c)!] as const] : [])));
}

/**
 * Each type's test units brought to its count: units removed at random
 * (the rest stay, in their order), or added at random from `candidates`.
 */
export function adjustTestUnits(
  current: Record<TestSetType, readonly number[]>,
  counts: Record<TestSetType, number>,
  candidates: readonly number[],
  seed: number,
): { name: TestSetType; units: number[] }[] {
  let pool = seededShuffle([...candidates], seed);
  return TEST_SET_TYPES.flatMap((name) => {
    const now = current[name];
    const want = Math.max(0, Math.floor(counts[name]));
    let units: number[];
    if (want <= now.length) {
      const stay = new Set(seededShuffle([...now], seed).slice(0, want));
      units = now.filter((u) => stay.has(u));
    } else {
      units = [...now, ...pool.slice(0, want - now.length)];
      pool = pool.slice(want - now.length);
    }
    return units.length > 0 ? [{ name, units }] : [];
  });
}

/** The test units the plan uses: the current ones, or adjusted to the counts. */
function planTests(input: CoderSetInput, choices: CoderSetChoices) {
  const current = currentTests(input.groups);
  if (choices.keepTests) return { tests: TEST_SET_TYPES.flatMap((t) => current[t]), testSets: null };
  const inTests = new Set(TEST_SET_TYPES.flatMap((t) => current[t]));
  const drawn = adjustTestUnits(
    current,
    choices.testCounts,
    input.unitIds.filter((u) => !inTests.has(u)),
    choices.seed,
  );
  return { tests: drawn.flatMap((s) => s.units), testSets: testSetsOf(drawn) };
}

/**
 * What the choices make of the units for these coders (ids, or keys for
 * coders still to be made): the test units, `leaveOpen` units nobody
 * coded without a coder, and the rest divided, each unit to `perUnit`
 * coders, those with the fewest units first. A coder keeps the units
 * they coded.
 */
export function planCoderSet(input: CoderSetInput, coders: readonly string[], choices: CoderSetChoices): CoderSetPlan {
  const { tests, testSets } = planTests(input, choices);
  const keep = codedBy(input, coders);
  const notOpen = new Set([...tests, ...[...keep.values()].flat()]);
  const open = seededShuffle(
    input.unitIds.filter((u) => !notOpen.has(u)),
    choices.seed + 1,
  ).slice(0, Math.max(0, choices.leaveOpen));
  if (coders.length === 0) return { sets: [], testSets, kept: 0, open: open.length };
  const { sets, kept } = distributeUnits(input.unitIds, [...coders], {
    perUnit: choices.perUnit,
    seed: choices.seed,
    testUnits: [...tests, ...open],
    keep,
  });
  return {
    sets: sets.map((s) => ({ name: s.name, unitIds: s.units, ordered: false })),
    testSets,
    kept,
    open: open.length,
  };
}

/** Why the choices can't be saved, or null if they can. */
export function coderSetProblem(input: CoderSetInput, coders: number, choices: CoderSetChoices): string | null {
  if (input.unitIds.length === 0) return "The study has no units yet: upload them first.";
  if (coders === 0) return "Add at least one coder.";
  if (choices.perUnit < 1) return "Each unit needs at least 1 coder.";
  if (choices.perUnit > coders) return `Coders per unit can be at most ${coders}, the number of coders.`;
  const tests = choices.keepTests
    ? TEST_SET_TYPES.reduce((n, t) => n + currentTestCounts(input.groups)[t], 0)
    : TEST_SET_TYPES.reduce((n, t) => n + choices.testCounts[t], 0);
  if (tests + choices.leaveOpen >= input.unitIds.length)
    return `There are ${input.unitIds.length} units: leave some for the coders.`;
  return null;
}
