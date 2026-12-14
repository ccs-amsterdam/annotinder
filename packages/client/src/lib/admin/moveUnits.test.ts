import { describe, expect, it } from "vitest";
import { alsoIn, coderCounts, giveUnits, spreadUnits, type CoderWork } from "./moveUnits";

const set = (name: string, unitIds: number[]) => ({ name, unitIds, ordered: false });
const work: CoderWork = new Map([
  ["a", { coded: new Set([1, 2]), served: new Set([3]) }],
  ["c", { coded: new Set([9]), served: new Set() }],
]);
const sets = [set("a", [1, 2, 3, 4, 5]), set("b", [6, 7]), set("c", [8, 9, 10])];

describe("moving units between coders", () => {
  it("counts what each coder coded and has left", () => {
    expect(coderCounts(sets, work)).toEqual([
      { coder: "a", units: 5, coded: 2, toCode: 3 },
      { coder: "b", units: 2, coded: 0, toCode: 2 },
      { coder: "c", units: 3, coded: 1, toCode: 2 },
    ]);
  });

  it("hands out a coder's uncoded units to whoever has the fewest left; the coded ones stay", () => {
    const { sets: next, moved } = spreadUnits(sets, "c", work);
    expect(moved).toBe(2);
    expect(next.find((s) => s.name === "c")!.unitIds).toEqual([9]);
    expect(next.find((s) => s.name === "b")!.unitIds).toHaveLength(3);
    expect(next.find((s) => s.name === "a")!.unitIds).toHaveLength(6);
    // Without coded units, the coder leaves the coder set
    const { sets: without } = spreadUnits(sets, "b", work);
    expect(without.map((s) => s.name)).toEqual(["a", "c"]);
    expect(without.flatMap((s) => s.unitIds).sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it("moves a coder's uncoded units to one coder, after theirs, without units they have", () => {
    const { sets: next, given } = giveUnits(sets, "a", "c", "move", work);
    expect(given).toBe(3);
    expect(next.find((s) => s.name === "a")!.unitIds).toEqual([1, 2]);
    expect(next.find((s) => s.name === "c")!.unitIds).toEqual([8, 9, 10, 3, 4, 5]);
    // Without coded units, the coder leaves the coder set
    expect(giveUnits(sets, "b", "a", "move", work).sets.map((s) => s.name)).toEqual(["a", "c"]);
    // A unit the other coder has already leaves the coder too
    const shared = giveUnits([set("a", [1, 3, 4]), set("b", [3])], "a", "b", "move", work).sets;
    expect(shared).toEqual([set("a", [1]), set("b", [3, 4])]);
  });

  it("copies all units or the uncoded ones, the coder keeping them; a new coder gets the order too", () => {
    const ordered = [{ ...set("a", [5, 4, 3, 2, 1]), ordered: true }, set("c", [3])];
    const all = giveUnits(ordered, "a", "new", "copy all", work);
    expect(all.given).toBe(5);
    expect(all.sets).toEqual([ordered[0], ordered[1], { name: "new", unitIds: [5, 4, 3, 2, 1], ordered: true }]);
    const uncoded = giveUnits(ordered, "a", "c", "copy uncoded", work);
    expect(uncoded.given).toBe(2);
    expect(uncoded.sets.find((s) => s.name === "c")).toEqual({ name: "c", unitIds: [3, 5, 4], ordered: true });
    expect(uncoded.sets.find((s) => s.name === "a")!.unitIds).toEqual([5, 4, 3, 2, 1]);
  });

  it("moves a unit that is in several sets out of one coder's set only: the others keep it", () => {
    const shared = [set("a", [1, 3, 4]), set("b", [3, 6]), set("c", [8])];
    // Coder a coded 1; 3 is also b's
    expect(alsoIn(shared, "a", work)).toEqual([{ coder: "b", units: 1 }]);
    expect(giveUnits(shared, "a", "c", "move", work).sets).toEqual([
      set("a", [1]),
      set("b", [3, 6]),
      set("c", [8, 3, 4]),
    ]);
    // Spread: b has 3 already, so c takes it (and 4, having the fewest left); b keeps theirs
    expect(spreadUnits(shared, "a", work).sets).toEqual([set("a", [1]), set("b", [3, 6]), set("c", [8, 4, 3])]);
    // A unit the coder coded stays theirs, also when others have it
    expect(alsoIn([set("a", [1]), set("b", [1])], "a", work)).toEqual([]);
  });
});
