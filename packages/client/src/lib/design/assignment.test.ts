import { describe, expect, it } from "vitest";
import type { SetGroupResponse } from "@annotinder/contracts";
import { columnValues, shareSummary } from "./assignment";

const group = (name: SetGroupResponse["name"], sets: string[]): SetGroupResponse => ({
  name,
  sets: sets.map((s) => ({ name: s, unitIds: [], ordered: false })),
});
const groups = [group("coder_set", ["anna", "bob"]), group("condition_set", ["control", "experiment"])];

describe("who gets which units, in the editor", () => {
  it("a column's values", () => {
    expect(columnValues(groups, "coder_set")).toEqual(["anna", "bob"]);
    expect(columnValues(groups, "part_set")).toEqual([]);
  });
});

describe("share summaries", () => {
  it("say whose units a unit block hands out, with its part", () => {
    expect(shareSummary({ mode: "all", conditions: [] })).toBe("Every coder gets all units.");
    expect(shareSummary({ mode: "own", conditions: ["framing", "tone"] }, "post")).toBe(
      "Each coder gets the units of their set, of their groups (framing, tone); this block only those of part “post”.",
    );
  });
});
