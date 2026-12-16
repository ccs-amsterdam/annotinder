import { describe, expect, it } from "vitest";
import { clampOffset, roleCells, unitFieldText } from "./unitsTable";

describe("a unit's field as text", () => {
  it("writes a list as its labels", () => {
    expect(unitFieldText(["a", { label: "Bee", value: "b" }])).toBe("a; Bee");
  });

  it("writes other values as they are, nothing as empty", () => {
    expect(unitFieldText("text")).toBe("text");
    expect(unitFieldText(3)).toBe("3");
    expect(unitFieldText(false)).toBe("false");
    expect(unitFieldText(null)).toBe("");
    expect(unitFieldText(undefined)).toBe("");
  });
});

describe("the page of units shown", () => {
  it("is the last page when the asked one no longer exists", () => {
    expect(clampOffset(100, 100, 50)).toBe(50);
    expect(clampOffset(100, 101, 50)).toBe(100);
    expect(clampOffset(50, 0, 50)).toBe(0);
    expect(clampOffset(0, 10, 50)).toBe(0);
  });
});

describe("a unit's sets in a set column", () => {
  it("lists its sets, with its position in an ordered set", () => {
    const cells = roleCells(
      [
        {
          name: "part_set",
          sets: [
            { name: "pre", unitIds: [2, 1], ordered: true },
            { name: "post", unitIds: [1], ordered: false },
          ],
        },
      ],
      (_, set) => set.toUpperCase(),
    );
    expect(cells.get("part_set")?.get(1)).toBe("PRE (position 2), POST");
    expect(cells.get("part_set")?.get(2)).toBe("PRE (position 1)");
  });
});
