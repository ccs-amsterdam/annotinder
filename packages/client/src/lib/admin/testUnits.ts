import {
  CODER_SET,
  TEST_SET,
  TEST_SET_TYPES,
  seededShuffle,
  type CoderUnits,
  type SetGroupResponse,
  type TestSetType,
  type UnitSet,
} from "@annotinder/contracts";
import type { UnitKind } from "../design/unitKinds";

// Test units (docs/architecture.md §6.2): units every coder gets, besides
// their own. Made on the Units page (a unit's kind, or "Make test units")
// and on a team's Coders page ("Assign test units").

/** The test units per type. */
export function testUnitCounts(groups: readonly SetGroupResponse[]): Record<TestSetType, number> {
  const tests = groups.find((g) => g.name === TEST_SET)?.sets ?? [];
  return Object.fromEntries(
    TEST_SET_TYPES.map((t) => [t, tests.find((s) => s.name === t)?.unitIds.length ?? 0]),
  ) as Record<TestSetType, number>;
}

/** Per unit, how many coders it has: those with it in their coder set, and those who coded it. */
export function unitCoderCounts(groups: readonly SetGroupResponse[], coderUnits: CoderUnits): Map<number, number> {
  const coders = new Map<number, Set<string>>();
  const add = (unit: number, coder: string) => coders.set(unit, (coders.get(unit) ?? new Set()).add(coder));
  for (const set of groups.find((g) => g.name === CODER_SET)?.sets ?? [])
    for (const unit of set.unitIds) add(unit, set.name);
  for (const { coder, coded } of coderUnits.coders) for (const unit of coded) add(unit, coder);
  return new Map([...coders].map(([unit, set]) => [unit, set.size]));
}

/**
 * "Make test units": per type this many units, the units with the most
 * coders first (equals in a seeded random order), as the test set's sets.
 * Practice units come in the order picked (`practice#1`, ...).
 */
export function pickTestUnits(
  unitIds: readonly number[],
  coders: ReadonlyMap<number, number>,
  wanted: Record<TestSetType, number>,
  seed: number,
): UnitSet[] {
  const count = (unit: number) => coders.get(unit) ?? 0;
  let left = seededShuffle([...unitIds], seed).sort((a, b) => count(b) - count(a));
  return TEST_SET_TYPES.flatMap((name) => {
    const taken = left.slice(0, Math.max(0, wanted[name]));
    left = left.slice(taken.length);
    return taken.length > 0 ? [{ name, unitIds: taken, ordered: name === "practice" }] : [];
  });
}

/** A unit's kind: its test set, or normal. */
export function kindOf(groups: readonly SetGroupResponse[], unit: number): UnitKind {
  const set = groups.find((g) => g.name === TEST_SET)?.sets.find((s) => s.unitIds.includes(unit));
  return (set?.name as TestSetType | undefined) ?? "normal";
}

/**
 * The test set's sets with these units of this kind: out of the other test
 * sets, and at the end of their own (normal: in none).
 */
export function testSetsWithKind(
  groups: readonly SetGroupResponse[],
  ids: readonly number[],
  kind: UnitKind,
): UnitSet[] {
  const moved = new Set(ids);
  const sets = (groups.find((g) => g.name === TEST_SET)?.sets ?? []).map((s) => ({
    ...s,
    unitIds: s.unitIds.filter((id) => !moved.has(id)),
  }));
  if (kind !== "normal") {
    const own = sets.find((s) => s.name === kind);
    if (own) own.unitIds.push(...ids);
    else sets.push({ name: kind, unitIds: [...ids], ordered: kind === "practice" });
  }
  return sets.filter((s) => s.unitIds.length > 0);
}
