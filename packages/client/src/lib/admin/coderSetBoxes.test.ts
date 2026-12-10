import { describe, expect, it } from "vitest";
import type { CoderResponse, CoderSet } from "@annotinder/contracts";
import { movable, setProgress, setsOfCoder, setUnitsText, unassignedSets } from "./coderSetBoxes";

const set = (name: string, over: Partial<CoderSet> = {}): CoderSet => ({
  name,
  units: 10,
  draftUnits: 10,
  coder: null,
  started: false,
  done: 0,
  ...over,
});

describe("coder set boxes", () => {
  it("lists a coder's sets in their order, and the sets nobody has in a natural order", () => {
    const sets = [set("set10"), set("set2"), set("anna", { coder: "k7" }), set("set01", { coder: "k7" })];
    const coder = { coder: "k7", sets: ["set01", "anna", "gone"] } as CoderResponse;
    expect(setsOfCoder(coder, sets).map((s) => s.name)).toEqual(["set01", "anna"]);
    expect(unassignedSets(sets).map((s) => s.name)).toEqual(["set2", "set10"]);
  });

  it("says how far a set is, and whether its units will change", () => {
    expect(setUnitsText(set("a", { done: 4 }))).toBe("4 / 10");
    expect(setUnitsText(set("a", { draftUnits: 12 }))).toBe("0 / 10 (draft: 12)");
    expect(setUnitsText(set("a", { units: null, draftUnits: 5 }))).toBe("5 (not deployed)");
    expect(setUnitsText(set("a", { draftUnits: null }))).toBe("0 / 10 (gone from the draft)");
    expect(setProgress(set("a", { done: 5 }))).toBe(0.5);
    expect(setProgress(set("a", { units: 0, draftUnits: 0 }))).toBe(0);
  });

  it("moves only sets nobody started", () => {
    expect(movable(set("a"))).toBe(true);
    expect(movable(set("a", { started: true }))).toBe(false);
  });
});
