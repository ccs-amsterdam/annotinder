import { describe, expect, it } from "vitest";
import type { CoderResponse } from "@annotinder/contracts";
import { distributionSummary, otherWay } from "./distributionText";

describe("the distribution in one line", () => {
  it("names the mode, and the coders per unit of units that still need coders", () => {
    expect(distributionSummary({ mode: "all" })).toBe("All units");
    expect(distributionSummary({ mode: "own" })).toBe("A set per coder");
    expect(distributionSummary({ mode: "divided", divide: { priority: "random", codersPerUnit: { min: 1 } } })).toBe(
      "Units that still need coders: each unit to 1 coder, random",
    );
    expect(
      distributionSummary({
        mode: "divided",
        divide: { priority: "batch", batchSize: 50, codersPerUnit: { min: 2, max: 6 } },
      }),
    ).toBe("Units that still need coders: each unit to 2–6 coders, random, in batches of 50");
    expect(
      distributionSummary({
        mode: "divided",
        divide: { priority: "random", codersPerUnit: { max: 5 }, until: { agree: 2, questions: ["q"] } },
      }),
    ).toBe("Units that still need coders: each unit until 2 coders agree (at most 5), random");
  });

  it("the other way coders get units: the one they share, or none", () => {
    const coders = (...modes: CoderResponse["distribution"][]) =>
      modes.map((distribution) => ({ distribution }) as CoderResponse);
    expect(otherWay(coders("own", "own", "all"), "all")).toBe("own");
    expect(otherWay(coders("own", "divided"), "all")).toBeNull();
    expect(otherWay(coders("all"), "all")).toBeNull();
  });
});
