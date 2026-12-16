import { describe, expect, it } from "vitest";
import { Assignment, CoderUnitsAssignSchema, type AssignInput } from "./assignUnits.js";

const units = [1, 2, 3, 4, 5, 6];

function assignment(input: Omit<Partial<AssignInput>, "sets"> & { sets: Record<string, number[]> }): Assignment {
  return new Assignment({
    units,
    perUnit: 1,
    ...input,
    sets: new Map(Object.entries(input.sets)),
    coded: input.coded ?? new Map(),
  });
}

const setOf = (a: Assignment, coder: string) =>
  a
    .coderSets()
    .find((s) => s.name === coder)!
    .unitIds.sort();

describe("assigning units to a team's coders", () => {
  it("adds units with the fewest coders first, never past the coders per unit", () => {
    const a = assignment({ sets: { anna: [1, 2], bob: [] }, perUnit: 2 });
    expect(a.room("bob")).toBe(6);
    expect(a.apply([{ coder: "bob", units: 4 }])).toEqual([]);
    // The four units nobody had
    expect(setOf(a, "bob")).toEqual([3, 4, 5, 6]);
    // Five more don't fit: the two left go
    expect(a.apply([{ coder: "bob", units: 5 }])).toEqual(["bob"]);
    expect(setOf(a, "bob")).toEqual([1, 2, 3, 4, 5, 6]);
    expect(a.canAdd("bob")).toBe(false);
    expect(a.room("anna")).toBe(4);
  });

  it("takes uncoded units away, those with the most coders first; coded units stay", () => {
    const a = assignment({ sets: { anna: [1, 2, 3], bob: [3] }, perUnit: 2, coded: new Map([["anna", [1]]]) });
    expect(a.uncoded("anna")).toBe(2);
    expect(a.remove("anna", 1)).toBe(1);
    expect(setOf(a, "anna")).toEqual([1, 2]);
    expect(a.remove("anna", 5)).toBe(1);
    expect(setOf(a, "anna")).toEqual([1]);
  });

  it("applies changes all together: taken away first, then added in turn; says whose change didn't fit", () => {
    const a = assignment({ sets: { anna: [1, 2, 3, 4], bob: [], carla: [] } });
    expect(
      a.apply([
        { coder: "bob", units: 2 },
        { coder: "carla", units: 2 },
        { coder: "anna", units: -2 },
      ]),
    ).toEqual([]);
    expect(a.coderSets().map((s) => s.unitIds.length)).toEqual([2, 2, 2]);
    expect(
      a
        .apply([
          { coder: "bob", units: 1 },
          { coder: "dave", units: 1 },
        ])
        .sort(),
    ).toEqual(["bob", "dave"]);
  });

  it("distributes every unit that can take a coder: evenly, or to the fewest uncoded first", () => {
    const evenly = assignment({ sets: { anna: [1, 2], bob: [] } });
    expect(Object.fromEntries(evenly.distribute(units, ["anna", "bob"], "evenly"))).toEqual({ anna: 2, bob: 2 });
    const fewest = assignment({ sets: { anna: [1, 2], bob: [] } });
    expect(Object.fromEntries(fewest.distribute(units, ["anna", "bob"], "fewest"))).toEqual({ anna: 1, bob: 3 });
    expect(fewest.rows()).toEqual([
      { coders: 0, unassigned: 0, assigned: 0, done: 0 },
      { coders: 1, unassigned: 0, assigned: 6, done: 0 },
    ]);
  });

  it("distributes only the units given, in their order, spreading each stratum over the coders", () => {
    const a = assignment({ sets: { anna: [], bob: [] } });
    // Units 1 to 4 are "a", 5 and 6 "b"
    const stratum = (unit: number) => (unit <= 4 ? "a" : "b");
    expect(Object.fromEntries(a.distribute([1, 2, 3, 5, 6], ["anna", "bob"], "evenly", stratum))).toEqual({
      anna: 3,
      bob: 2,
    });
    expect(setOf(a, "anna")).toEqual([1, 3, 6]);
    expect(setOf(a, "bob")).toEqual([2, 5]);
    expect(a.uncoded("anna") + a.uncoded("bob")).toBe(5);
  });

  it("counts the units per number of coders: unassigned, assigned, and done by all their coders", () => {
    const a = assignment({
      sets: { anna: [1, 2], bob: [2, 3] },
      perUnit: 2,
      coded: new Map([
        ["anna", [1, 2]],
        ["bob", [3]],
      ]),
    });
    expect(a.rows()).toEqual([
      { coders: 0, unassigned: 3, assigned: 0, done: 0 },
      { coders: 1, unassigned: 0, assigned: 0, done: 2 },
      { coders: 2, unassigned: 0, assigned: 1, done: 0 },
    ]);
  });

  it("refuses a change of no units", () => {
    expect(CoderUnitsAssignSchema.safeParse({ changes: [{ coder: "a", units: 0 }] }).success).toBe(false);
    expect(CoderUnitsAssignSchema.safeParse({ changes: [{ coder: "a", units: -3 }] }).success).toBe(true);
  });
});
