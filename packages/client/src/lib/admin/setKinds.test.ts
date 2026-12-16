import { describe, expect, it } from "vitest";
import type { SetGroupResponse } from "@annotinder/contracts";
import { groupSetNames, setColumnLabel, TEST_SET_INFO, unitsWithoutValue } from "./setKinds";

describe("set kinds", () => {
  it("label the role columns and explain each test set", () => {
    expect(setColumnLabel("coder_set")).toBe("Coder set");
    expect(setColumnLabel("test_set")).toBe("Test set");
    expect(setColumnLabel("framing")).toBe("Group set framing");
    for (const name of ["overlap", "practice", "check"] as const) expect(TEST_SET_INFO[name]).toBeTruthy();
  });
});

describe("units without a value", () => {
  const set = (name: string, unitIds: number[], ordered = false) => ({ name, unitIds, ordered });
  const groups: SetGroupResponse[] = [
    { name: "coder_set", sets: [set("anna", [1, 2]), set("bob", [2, 3])] },
    { name: "part_set", sets: [set("pre", [1])] },
    { name: "test_set", sets: [set("check", [4])] },
  ];
  const units = [1, 2, 3, 4, 5, 6, 7, 8];

  it("finds the units with no value that aren't test units", () => {
    expect(unitsWithoutValue(units, groups, "coder_set")).toEqual([5, 6, 7, 8]);
    expect(unitsWithoutValue(units, groups, "part_set")).toEqual([2, 3, 5, 6, 7, 8]);
    expect(unitsWithoutValue(units, groups, "framing")).toEqual([1, 2, 3, 5, 6, 7, 8]);
  });
});

describe("group sets", () => {
  it("are the set columns without a role", () => {
    const groups: SetGroupResponse[] = ["coder_set", "tone", "test_set", "framing"].map((name) => ({ name, sets: [] }));
    expect(groupSetNames(groups)).toEqual(["tone", "framing"]);
  });
});
