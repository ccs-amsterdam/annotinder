import { describe, expect, it } from "vitest";
import {
  addToSets,
  roleColumnProblem,
  setEntriesOf,
  setsFromColumn,
  unitAssigned,
  splitIntoSets,
  distributeUnits,
} from "./sets.js";

describe("setsFromColumn", () => {
  const unit = (unitId: number, value: unknown) => ({ unitId, externalId: `u${unitId}`, value: value as never });

  it("reads a name, a list, positions and other single values", () => {
    expect(setEntriesOf("post")).toEqual([{ set: "post" }]);
    expect(setEntriesOf(' "post" ')).toEqual([{ set: "post" }]);
    expect(setEntriesOf('["pre", "post"]')).toEqual([{ set: "pre" }, { set: "post" }]);
    expect(setEntriesOf('{"pre": 1, "post": 4}')).toEqual([
      { set: "pre", position: 1 },
      { set: "post", position: 4 },
    ]);
    expect(setEntriesOf(2)).toEqual([{ set: "2" }]);
    expect(setEntriesOf(["a", { label: "B", value: "b" }])).toEqual([{ set: "a" }, { set: "b" }]);
    expect(setEntriesOf(null)).toEqual([]);
    expect(setEntriesOf(" ")).toEqual([]);
  });

  it("refuses what can't name sets", () => {
    expect(setEntriesOf("[not json")).toMatchObject({ error: expect.stringContaining("not JSON") });
    expect(setEntriesOf('{"pre": 0}')).toMatchObject({ error: expect.stringContaining("position") });
    expect(setEntriesOf('["a", "a"]')).toMatchObject({ error: expect.stringContaining("twice") });
    expect(setEntriesOf("a;b")).toMatchObject({ error: expect.stringContaining("no ; or #") });
  });

  it("makes a set per value: unordered in the units' order, ordered by position", () => {
    expect(setsFromColumn([unit(1, '{"a": 2, "b": 1}'), unit(2, '{"a": 1}'), unit(3, null), unit(4, '["c"]')])).toEqual(
      [
        { name: "a", unitIds: [2, 1], ordered: true },
        { name: "b", unitIds: [1], ordered: true },
        { name: "c", unitIds: [4], ordered: false },
      ],
    );
    expect(setsFromColumn([unit(1, "a"), unit(2, "b"), unit(3, "a")])).toEqual([
      { name: "a", unitIds: [1, 3], ordered: false },
      { name: "b", unitIds: [2], ordered: false },
    ]);
    expect(setsFromColumn([unit(1, '{"b": 2}'), unit(2, '{"b": 1}')])).toEqual([
      { name: "b", unitIds: [2, 1], ordered: true },
    ]);
  });

  it("refuses a set with positions for some units only, naming the unit of a bad value", () => {
    expect(setsFromColumn([unit(1, "a"), unit(2, '{"a": 2, "b": 2}')])).toMatchObject({
      error: expect.stringContaining("all or none"),
    });
    expect(setsFromColumn([unit(7, "[x")])).toMatchObject({ error: expect.stringContaining("Unit 'u7'") });
  });
});

describe("splitIntoSets", () => {
  it("divides the units evenly, reproducibly", () => {
    const ids = Array.from({ length: 11 }, (_, i) => i + 1);
    const sets = splitIntoSets(ids, { sets: 4 });
    expect(sets.map((s) => [s.name, s.units.length])).toEqual([
      ["s1", 3],
      ["s2", 3],
      ["s3", 3],
      ["s4", 2],
    ]);
    expect(new Set(sets.flatMap((s) => s.units)).size).toBe(11);
    expect(splitIntoSets(ids, { sets: 3, seed: 7 })).toEqual(splitIntoSets(ids, { sets: 3, seed: 7 }));
    expect(splitIntoSets(ids, { sets: 2, shuffle: false, prefix: "part" })).toMatchObject([
      { name: "part1", units: [1, 2, 3, 4, 5, 6] },
      { name: "part2" },
    ]);
  });

  it("gives each unit to several sets: coders per unit", () => {
    const ids = Array.from({ length: 6 }, (_, i) => i + 1);
    const sets = splitIntoSets(ids, { sets: 3, perUnit: 2, shuffle: false });
    expect(sets.map((s) => s.units)).toEqual([
      [1, 3, 4, 6],
      [1, 2, 4, 5],
      [2, 3, 5, 6],
    ]);
  });
});

describe("addToSets", () => {
  const sets = [
    { name: "s1", unitIds: [1, 2, 3], ordered: false },
    { name: "s2", unitIds: [4, 5], ordered: false },
    { name: "s3", unitIds: [6], ordered: false },
  ];
  it("distributes new units over the existing sets, smallest first", () => {
    const next = addToSets(sets, [7, 8, 9], "distribute");
    expect(next.map((s) => s.unitIds.length)).toEqual([3, 3, 3]);
    expect(new Set(next.flatMap((s) => s.unitIds))).toEqual(new Set([1, 2, 3, 4, 5, 6, 7, 8, 9]));
  });
  it("makes new sets the average size, named on", () => {
    const next = addToSets(sets, [10, 11, 12, 13, 14, 15], "new");
    expect(next.map((s) => [s.name, s.unitIds.length])).toEqual([
      ["s1", 3],
      ["s2", 2],
      ["s3", 1],
      // average 2: three new sets of 2
      ["s4", 2],
      ["s5", 2],
      ["s6", 2],
    ]);
  });
});

describe("distributeUnits", () => {
  it("divides the units; as many coders per unit as coders: everyone codes everything", () => {
    const units = Array.from({ length: 20 }, (_, i) => i + 1);
    const one = distributeUnits(units, ["a", "b"], { seed: 4 }).sets;
    expect(one.flatMap((s) => s.units).sort((x, y) => x - y)).toEqual(units);
    const all = distributeUnits(units, ["a", "b"], { perUnit: 2 }).sets;
    expect(all.map((s) => s.units.length)).toEqual([20, 20]);
  });

  it("leaves test units out", () => {
    const units = Array.from({ length: 10 }, (_, i) => i + 1);
    const { sets } = distributeUnits(units, ["a", "b"], { testUnits: [1, 2, 3] });
    expect(sets.flatMap((s) => s.units).sort((x, y) => x - y)).toEqual([4, 5, 6, 7, 8, 9, 10]);
  });

  const units = Array.from({ length: 12 }, (_, i) => i + 1);
  const sizes = (sets: { name: string; units: number[] }[]) => sets.map((s) => s.units.length);

  it("gives every unit to perUnit coders, evenly; test units are no coder's own", () => {
    const { sets } = distributeUnits(units, ["a", "b", "c"], { perUnit: 2, testUnits: [1, 2, 3] });
    expect(sets.map((s) => s.name)).toEqual(["a", "b", "c"]);
    expect(sizes(sets)).toEqual([6, 6, 6]);
    const count = new Map<number, number>();
    for (const s of sets) for (const u of s.units) count.set(u, (count.get(u) ?? 0) + 1);
    expect([...count.values()].every((n) => n === 2)).toBe(true);
  });

  it("keeps the units coders already have, then fills up the rest", () => {
    const keep = new Map([
      ["a", [1, 2, 3, 4]],
      ["gone", [5]],
    ]);
    const { sets, kept } = distributeUnits(units, ["a", "b", "c"], { seed: 1, keep });
    expect(kept).toBe(4);
    expect(sets[0].units).toEqual(expect.arrayContaining([1, 2, 3, 4]));
    // One coder per unit: every unit once, about evenly
    expect(sizes(sets).reduce((x, y) => x + y, 0)).toBe(12);
    expect(Math.max(...sizes(sets)) - Math.min(...sizes(sets))).toBeLessThanOrEqual(1);
  });
});

describe("roleColumnProblem", () => {
  it("takes only the test sets in test_set, one per unit; set columns any values", () => {
    const set = (name: string, unitIds: number[]) => ({ name, unitIds, ordered: false });
    expect(roleColumnProblem("test_set", [set("practice", [1, 2]), set("check", [3])])).toBeNull();
    expect(roleColumnProblem("test_set", [set("_check", [1])])).toContain("not a test set");
    expect(roleColumnProblem("test_set", [set("practice", [1]), set("check", [1])])).toContain("one test set at most");
    expect(roleColumnProblem("part_set", [set("pre", [1]), set("post", [1])])).toBeNull();
  });
});

describe("unitAssigned", () => {
  const set = (name: string, unitIds: number[]) => ({ name, unitIds, ordered: false });
  const groups = [
    { name: "coder_set", sets: [set("anna", [1, 2])] },
    { name: "test_set", sets: [set("overlap", [5])] },
    { name: "framing", sets: [set("gain", [1]), set("loss", [3])] },
  ];
  const anna = { coder: "anna", groups: {} };

  it("gives a team's coder the units of their coder set, and the test units", () => {
    const assigned = unitAssigned({ unitIds: [1, 2, 3, 5], groups, own: true });
    expect([1, 2, 3, 5].map((id) => assigned(id, anna))).toEqual([true, true, false, true]);
    // A unit no longer in the study
    expect(unitAssigned({ unitIds: [2], groups, own: true })(1, anna)).toBe(false);
  });

  it("gives every unit with all units, narrowed by the coder's groups", () => {
    const assigned = unitAssigned({ unitIds: [1, 2, 3], groups, own: false });
    const loss = { coder: "c1", groups: { framing: "loss" } };
    expect([1, 2, 3].map((id) => assigned(id, loss))).toEqual([false, true, true]);
    expect([1, 2, 3].map((id) => assigned(id, { coder: "c2", groups: {} }))).toEqual([true, true, true]);
  });
});
