import { describe, expect, it } from "vitest";
import { distributionSummary, modesFor } from "./distributionText";

describe("the distribution in one line", () => {
  it("names the mode, and a shared queue's coders per unit", () => {
    expect(distributionSummary({ mode: "all" })).toBe("All units");
    expect(distributionSummary({ mode: "own" })).toBe("A set per coder");
    expect(distributionSummary({ mode: "divided", divide: { codersPerUnit: { min: 1 } } })).toBe(
      "Divided from a shared queue: each unit to 1 coder",
    );
    expect(distributionSummary({ mode: "divided", divide: { codersPerUnit: { min: 2, max: 6 } } })).toBe(
      "Divided from a shared queue: each unit to 2–6 coders",
    );
    expect(
      distributionSummary({
        mode: "divided",
        divide: { codersPerUnit: { max: 5 }, until: { agree: 2, questions: ["q"] } },
      }),
    ).toBe("Divided from a shared queue: each unit until 2 coders agree (at most 5)");
  });

  it("a set per coder is for expert coders only", () => {
    expect(modesFor("crowd").map((m) => m.mode)).toEqual(["all", "divided"]);
    expect(modesFor("expert").map((m) => m.mode)).toEqual(["all", "divided", "own"]);
  });
});
