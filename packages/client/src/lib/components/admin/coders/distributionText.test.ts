import { describe, expect, it } from "vitest";
import { distributionLabel, distributionSummary } from "./distributionText";

describe("the distribution in words", () => {
  it("says the way, and for divided units their numbers", () => {
    expect(distributionSummary({ mode: "all" })).toBe("All units");
    expect(distributionSummary({ mode: "own" })).toBe("A set per coder");
    expect(distributionSummary({ mode: "mixed" })).toBe("Mixed");
    expect(distributionSummary({ mode: "divided", divide: { priority: "random", codersPerUnit: { min: 1 } } })).toBe(
      "Units that still need coders: each unit to 1 coder, random",
    );
    expect(
      distributionSummary({
        mode: "divided",
        divide: { priority: "batch", batchSize: 20, codersPerUnit: { min: 2, max: 6 } },
      }),
    ).toBe("Units that still need coders: each unit to 2–6 coders, random, in batches of 20");
    expect(
      distributionSummary({
        mode: "divided",
        divide: { priority: "random", codersPerUnit: { max: 5 }, until: { agree: 2, questions: ["q"] } },
      }),
    ).toBe("Units that still need coders: each unit until 2 coders agree (at most 5), random");
  });

  it("in a few words: the way only", () => {
    expect(distributionLabel({ mode: "divided", divide: { priority: "random" } })).toBe("Units that still need coders");
    expect(distributionLabel({ mode: "mixed" })).toBe("Mixed");
  });
});
