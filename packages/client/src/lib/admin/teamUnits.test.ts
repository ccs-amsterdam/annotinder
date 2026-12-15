import { describe, expect, it } from "vitest";
import {
  assignmentWith,
  changeList,
  changeText,
  distributed,
  testUnitCounts,
  withChange,
  type AssignData,
} from "./teamUnits";

/** Six units, the sixth a test unit; anna has units 1 and 2 and coded 1. */
const data = (extra: Partial<AssignData> = {}): AssignData => ({
  unitIds: [1, 2, 3, 4, 5, 6],
  groups: [
    { name: "coder_set", sets: [{ name: "anna", unitIds: [1, 2], ordered: false }] },
    { name: "test_set", sets: [{ name: "overlap", unitIds: [6], ordered: false }] },
  ],
  coders: ["anna", "bob"],
  coded: new Map([["anna", [1]]]),
  perUnit: 1,
  ...extra,
});

describe("a team's units on the Coders page", () => {
  it("counts the test units per kind, and leaves them out of assigning", () => {
    expect(testUnitCounts(data().groups)).toEqual({ overlap: 1, practice: 0, gold: 0 });
    // Units 3, 4 and 5 are left for bob: not the test unit
    expect(assignmentWith(data(), new Map()).room("bob")).toBe(3);
  });

  it("adds the page's changes per coder; a change back to 0 is none", () => {
    let changes = withChange(new Map(), "bob", 2);
    changes = withChange(changes, "anna", -1);
    const preview = assignmentWith(data(), changes);
    expect(preview.uncoded("bob")).toBe(2);
    // Anna's coded unit stays
    expect(preview.uncoded("anna")).toBe(0);
    expect(changeList(changes)).toEqual([
      { coder: "bob", units: 2 },
      { coder: "anna", units: -1 },
    ]);
    expect(withChange(changes, "bob", -2).has("bob")).toBe(false);
  });

  it("distributes the units left over the chosen coders, on top of the changes, keeping to the coders per unit", () => {
    expect(Object.fromEntries(distributed(data(), new Map(), ["anna", "bob"], "fewest"))).toEqual({ anna: 1, bob: 2 });
    expect(Object.fromEntries(distributed(data(), new Map([["bob", 1]]), ["bob"], "evenly"))).toEqual({ bob: 3 });
    const two = data({ perUnit: 2 });
    expect(Object.fromEntries(distributed(two, new Map(), ["anna", "bob"], "evenly"))).toEqual({ anna: 3, bob: 5 });
  });

  it("writes a change as +n or −n", () => {
    expect(changeText(3)).toBe("+3");
    expect(changeText(-2)).toBe("−2");
  });
});
