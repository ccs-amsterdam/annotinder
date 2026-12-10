import { describe, expect, it } from "vitest";
import type { CoderResponse, SetGroupResponse } from "@annotinder/contracts";
import {
  adjustTestUnits,
  coderSetProblem,
  currentPerUnit,
  currentTestCounts,
  initialChoices,
  planCoderSet,
  unitsWithoutCoder,
  type CoderSetChoices,
  type CoderSetInput,
} from "./coderSet";
import { coderKey, keysToIds, readCoderLines } from "./coderLines";

const set = (name: string, unitIds: number[]) => ({ name, unitIds, ordered: false });
const coderSet = (...sets: ReturnType<typeof set>[]): SetGroupResponse => ({ name: "coder_set", sets });
const testSet = (...sets: ReturnType<typeof set>[]): SetGroupResponse => ({ name: "test_set", sets });

const input = (groups: SetGroupResponse[] = [], coded: [string, number[]][] = []): CoderSetInput => ({
  unitIds: [1, 2, 3, 4, 5, 6],
  groups,
  coded: new Map(coded),
});
const choices = (extra: Partial<CoderSetChoices> = {}): CoderSetChoices => ({
  perUnit: 1,
  keepTests: true,
  testCounts: { overlap: 0, practice: 0, gold: 0 },
  leaveOpen: 0,
  seed: 7,
  ...extra,
});
const unitsOf = (sets: { name: string; unitIds: number[] }[], name: string) =>
  [...(sets.find((s) => s.name === name)?.unitIds ?? [])].sort((a, b) => a - b);
const all = (sets: { unitIds: number[] }[]) => sets.flatMap((s) => s.unitIds).sort((a, b) => a - b);

describe("dividing the units", () => {
  it("gives every unit to one coder, about as many each", () => {
    const plan = planCoderSet(input(), ["anna", "bob"], choices());
    expect(plan.sets.map((s) => [s.name, s.unitIds.length])).toEqual([
      ["anna", 3],
      ["bob", 3],
    ]);
    expect(all(plan.sets)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(plan.testSets).toBeNull();
  });

  it("gives each unit to several coders", () => {
    const plan = planCoderSet(input(), ["anna", "bob", "carl"], choices({ perUnit: 2 }));
    expect(plan.sets.map((s) => s.unitIds.length)).toEqual([4, 4, 4]);
  });

  it("leaves a coder out who isn't in the list", () => {
    const groups = [coderSet(set("anna", [1, 2, 3]), set("bob", [4, 5, 6]))];
    expect(planCoderSet(input(groups), ["anna"], choices()).sets.map((s) => s.name)).toEqual(["anna"]);
  });

  it("keeps the units a coder coded with them", () => {
    const plan = planCoderSet(input([], [["bob", [1, 2, 3, 4]]]), ["anna", "bob"], choices());
    expect(unitsOf(plan.sets, "bob")).toEqual([1, 2, 3, 4]);
    expect(plan.kept).toBe(4);
  });

  it("leaves units without a coder, never units a coder coded", () => {
    const plan = planCoderSet(input([], [["bob", [1, 2]]]), ["anna", "bob"], choices({ leaveOpen: 3 }));
    expect(plan.open).toBe(3);
    const given = all(plan.sets);
    expect(given).toHaveLength(3);
    expect(given).toEqual(expect.arrayContaining([1, 2]));
  });
});

describe("the test units", () => {
  const groups = [testSet(set("overlap", [1, 2]))];

  it("stay as they are by default, out of the coders' units", () => {
    const plan = planCoderSet(input(groups), ["anna", "bob"], choices());
    expect(all(plan.sets)).toEqual([3, 4, 5, 6]);
    expect(plan.testSets).toBeNull();
  });

  it("are brought to the counts: the test set is written again", () => {
    const plan = planCoderSet(
      input(groups),
      ["anna"],
      choices({ keepTests: false, testCounts: { overlap: 1, practice: 2, gold: 0 } }),
    );
    expect(plan.testSets!.map((s) => [s.name, s.unitIds.length, s.ordered])).toEqual([
      ["overlap", 1, false],
      ["practice", 2, true],
    ]);
    expect(all(plan.sets)).toHaveLength(3);
    expect(planCoderSet(input(groups), ["anna"], choices({ keepTests: false })).testSets).toEqual([]);
  });

  it("change at random, keeping the rest", () => {
    const current = { overlap: [1, 2, 3], practice: [4], gold: [] };
    const out = adjustTestUnits(current, { overlap: 2, practice: 3, gold: 0 }, [5, 6, 7, 8], 1);
    const overlap = out.find((s) => s.name === "overlap")!.units;
    expect(overlap).toHaveLength(2);
    expect([1, 2, 3]).toEqual(expect.arrayContaining(overlap));
    const practice = out.find((s) => s.name === "practice")!.units;
    expect(practice[0]).toBe(4);
    expect(practice).toHaveLength(3);
    expect(out.some((s) => s.name === "gold")).toBe(false);
  });

  it("are counted per type", () => {
    expect(currentTestCounts([testSet(set("overlap", [1, 2]), set("gold", [3]))])).toEqual({
      overlap: 2,
      practice: 0,
      gold: 1,
    });
    expect(currentTestCounts([])).toEqual({ overlap: 0, practice: 0, gold: 0 });
  });
});

describe("the form's start", () => {
  it("takes the draft's coders per unit and units without a coder", () => {
    const groups = [coderSet(set("anna", [1, 2]), set("bob", [2, 3])), testSet(set("overlap", [6]))];
    expect(currentPerUnit(groups)).toBe(2);
    expect(currentPerUnit([])).toBe(1);
    expect(unitsWithoutCoder(input(groups))).toEqual([4, 5]);
    expect(initialChoices(input(groups))).toMatchObject({ perUnit: 2, keepTests: true, leaveOpen: 2 });
    expect(initialChoices(input()).leaveOpen).toBe(0);
  });
});

describe("what keeps the coder set from being made", () => {
  it("no units, no coders, or too many coders per unit", () => {
    expect(coderSetProblem({ ...input(), unitIds: [] }, 2, choices())).toBe(
      "The study has no units yet: upload them first.",
    );
    expect(coderSetProblem(input(), 0, choices())).toBe("Add at least one coder.");
    expect(coderSetProblem(input(), 2, choices({ perUnit: 3 }))).toBe(
      "Coders per unit can be at most 2, the number of coders.",
    );
    expect(coderSetProblem(input(), 2, choices())).toBeNull();
  });

  it("no unit left for the coders", () => {
    expect(coderSetProblem(input(), 2, choices({ leaveOpen: 6 }))).toBe(
      "There are 6 units: leave some for the coders.",
    );
    expect(
      coderSetProblem(input(), 2, choices({ keepTests: false, testCounts: { overlap: 3, practice: 2, gold: 1 } })),
    ).toBe("There are 6 units: leave some for the coders.");
    // Kept test units count as they are
    expect(coderSetProblem(input(), 2, choices({ testCounts: { overlap: 6, practice: 0, gold: 0 } }))).toBeNull();
  });
});

describe("the form's coders", () => {
  const coders = [{ coder: "c1", email: "anna@uni.nl", name: "Anna" }] as CoderResponse[];

  it("are the study's coders by address, or new ones", () => {
    const lines = readCoderLines("ANNA@uni.nl\nbob@uni.nl, Bob", coders);
    expect(lines.map((l) => [l.coder, l.name, l.error])).toEqual([
      ["c1", null, null],
      [null, "Bob", null],
    ]);
    expect(lines.map(coderKey)).toEqual(["c1", "new:bob@uni.nl"]);
    const toId = keysToIds([{ coder: "c2", email: "Bob@uni.nl" } as CoderResponse]);
    expect(lines.map(coderKey).map(toId)).toEqual(["c1", "c2"]);
  });

  it("an address twice, or no address, is an error", () => {
    expect(readCoderLines("bob@uni.nl\nbob@uni.nl\nnot an address", []).map((l) => l.error !== null)).toEqual([
      false,
      true,
      true,
    ]);
  });
});
