import { describe, expect, it } from "vitest";
import { compareValues, divideOrder, divideUnits, stratumOf, type UnitValues } from "./divideUnits.js";
import { UnitFilterParamSchema, conditionText, unitFilterParam } from "./unitFilter.js";

const values: UnitValues = new Map([
  [1, { topic: "sport", year: 2001 }],
  [2, { topic: "sport", year: 1999 }],
  [3, { topic: "politics", year: 2010 }],
  [4, { topic: "sport", year: null }],
  [5, { topic: "politics", year: 2005 }],
  [6, { topic: "sport", year: 2003 }],
]);
const ids = [1, 2, 3, 4, 5, 6];

describe("dividing units over sets", () => {
  it("orders by columns, numbers by size and no value last; without columns shuffled", () => {
    expect(divideOrder(ids, values, ["year"], 1)).toEqual([2, 1, 6, 5, 3, 4]);
    expect(divideOrder(ids, values, ["topic", "year"], 1)).toEqual([5, 3, 2, 1, 6, 4]);
    expect([...divideOrder(ids, values, [], 1)].sort()).toEqual(ids);
    expect(divideOrder(ids, values, [], 1)).toEqual(divideOrder(ids, values, [], 1));
    expect(compareValues("item 10", "item 9")).toBeGreaterThan(0);
  });

  it("gives each set the same mix of a stratified column, and about as many units", () => {
    const sets = divideUnits(ids, { names: ["a", "b"], stratum: stratumOf(values, ["topic"]) });
    const topics = (unitIds: number[]) => unitIds.map((u) => values.get(u)!.topic).sort();
    expect(sets.map((s) => topics(s.unitIds))).toEqual([
      ["politics", "sport", "sport"],
      ["politics", "sport", "sport"],
    ]);
  });

  it("keeps the order given in each set, and puts a unit in several sets", () => {
    const sets = divideUnits([6, 5, 4, 3, 2, 1], { names: ["a", "b", "c"], perUnit: 2 });
    expect(sets).toEqual([
      { name: "a", unitIds: [6, 5, 3, 2] },
      { name: "b", unitIds: [6, 4, 3, 1] },
      { name: "c", unitIds: [5, 4, 2, 1] },
    ]);
  });
});

describe("the units filter", () => {
  it("reads the query parameter, and says what a condition does", () => {
    const filter = [
      { field: "topic", op: "equals" as const, value: "sport" },
      { field: "year", op: "range" as const, min: 2000 },
    ];
    expect(UnitFilterParamSchema.parse(unitFilterParam(filter))).toEqual(filter);
    expect(UnitFilterParamSchema.safeParse("{").success).toBe(false);
    expect(UnitFilterParamSchema.safeParse('[{"field":"year","op":"range"}]').success).toBe(false);
    expect(filter.map(conditionText)).toEqual(["topic = sport", "year ≥ 2000"]);
    expect(conditionText({ field: "note", op: "equals", value: "" })).toBe("note is empty");
  });
});
