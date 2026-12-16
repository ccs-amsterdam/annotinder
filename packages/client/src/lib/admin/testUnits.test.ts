import { describe, expect, it } from "vitest";
import type { SetGroupResponse } from "@annotinder/contracts";
import { kindOf, pickTestUnits, testSetsWithKind, testUnitCounts, unitCoderCounts } from "./testUnits";

const groups: SetGroupResponse[] = [
  {
    name: "coder_set",
    sets: [
      { name: "anna", unitIds: [1, 2], ordered: false },
      { name: "bob", unitIds: [2], ordered: false },
    ],
  },
  { name: "test_set", sets: [{ name: "practice", unitIds: [5, 6], ordered: true }] },
];

describe("test units", () => {
  it("counts the test units per type", () => {
    expect(testUnitCounts(groups)).toEqual({ overlap: 0, practice: 2, check: 0 });
  });

  it("counts each unit's coders: in their coder set or coded by them, once each", () => {
    const counts = unitCoderCounts(groups, {
      coders: [
        { coder: "anna", coded: [1, 3], served: [1, 3] },
        { coder: "carl", coded: [2], served: [2] },
      ],
    });
    expect(Object.fromEntries(counts)).toEqual({ 1: 1, 2: 3, 3: 1 });
  });

  it("makes n test units of the units with the most coders, per type in turn", () => {
    const coders = new Map([
      [4, 3],
      [2, 2],
      [7, 1],
    ]);
    const sets = pickTestUnits([1, 2, 3, 4, 5, 6, 7], coders, { overlap: 2, practice: 1, check: 0 }, 3);
    expect(sets).toEqual([
      { name: "overlap", unitIds: [4, 2], ordered: false },
      { name: "practice", unitIds: [7], ordered: true },
    ]);
    // Equals in a seeded random order: the same every time
    expect(pickTestUnits([1, 2, 3, 4], new Map(), { overlap: 2, practice: 0, check: 0 }, 9)).toEqual(
      pickTestUnits([1, 2, 3, 4], new Map(), { overlap: 2, practice: 0, check: 0 }, 9),
    );
  });

  it("changes units' kind: out of the other test sets, at the end of their own; normal in none", () => {
    expect(kindOf(groups, 5)).toBe("practice");
    expect(kindOf(groups, 1)).toBe("normal");
    expect(testSetsWithKind(groups, [1, 5], "practice")).toEqual([
      { name: "practice", unitIds: [6, 1, 5], ordered: true },
    ]);
    expect(testSetsWithKind(groups, [5], "check")).toEqual([
      { name: "practice", unitIds: [6], ordered: true },
      { name: "check", unitIds: [5], ordered: false },
    ]);
    expect(testSetsWithKind(groups, [5, 6], "normal")).toEqual([]);
  });
});
