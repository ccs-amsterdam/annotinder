import { describe, expect, it } from "vitest";
import { nameTwice, setNames, whichUnits } from "./divideUnits";

describe("the dividing dialog", () => {
  it("names the sets as typed, or numbers them", () => {
    expect(setNames("parts", 2, "")).toEqual(["part1", "part2"]);
    expect(setNames("groups", 3, "")).toEqual(["g1", "g2", "g3"]);
    expect(setNames("parts", 5, "pre\npost, late")).toEqual(["pre", "post", "late"]);
    expect(nameTwice(["a", "b", "a"])).toBe("a");
  });

  it("sends the units chosen", () => {
    const from = { selected: [3, 1], filter: [{ field: "topic", op: "equals" as const, value: "x" }], empty: [7] };
    expect(whichUnits("all", from)).toEqual({ from: "all" });
    expect(whichUnits("selection", from)).toEqual({ from: "ids", ids: [3, 1] });
    expect(whichUnits("empty", from)).toEqual({ from: "ids", ids: [7] });
    expect(whichUnits("filter", from)).toEqual({ from: "filter", filter: from.filter });
  });
});
