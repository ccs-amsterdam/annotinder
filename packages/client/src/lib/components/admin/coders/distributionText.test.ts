import { describe, expect, it } from "vitest";
import { distributionSummary, modesFor } from "./distributionText";

describe("the distribution in one line", () => {
  it("names the mode, and a shared queue's coders per unit", () => {
    expect(distributionSummary({ mode: "all" })).toBe("All units");
    expect(distributionSummary({ mode: "own" })).toBe("A set per coder");
    expect(distributionSummary({ mode: "divided", divide: { priority: "random", codersPerUnit: { min: 1 } } })).toBe(
      "Divided from a shared queue: each unit to 1 coder, random",
    );
    expect(
      distributionSummary({
        mode: "divided",
        divide: { priority: "batch", batchSize: 50, codersPerUnit: { min: 2, max: 6 } },
      }),
    ).toBe("Divided from a shared queue: each unit to 2–6 coders, random, in batches of 50");
    expect(
      distributionSummary({
        mode: "divided",
        divide: { priority: "random", codersPerUnit: { max: 5 }, until: { agree: 2, questions: ["q"] } },
      }),
    ).toBe("Divided from a shared queue: each unit until 2 coders agree (at most 5), random");
  });

  it("a set per coder is for expert coders only", () => {
    expect(modesFor("crowd").map((m) => m.mode)).toEqual(["all", "divided"]);
    expect(modesFor("expert").map((m) => m.mode)).toEqual(["all", "divided", "own"]);
  });
});
