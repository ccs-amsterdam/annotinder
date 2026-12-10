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
  it("say whose units a loop hands out, with its part", () => {
    expect(shareSummary({ mode: "all", condition: null })).toBe("Every coder gets all units.");
    expect(shareSummary({ mode: "own", condition: "framing" }, "post")).toBe(
      "An expert coder gets the units of their coder set, of their condition (framing); this loop only those of part “post”.",
    );
  });
});
