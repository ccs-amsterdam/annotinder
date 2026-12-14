import { describe, expect, it } from "vitest";
import { distributionLabel } from "./distributionText";

describe("the distribution in words", () => {
  it("says the way only", () => {
    expect(distributionLabel({ mode: "all" })).toBe("All units");
    expect(distributionLabel({ mode: "own" })).toBe("A set per coder");
    expect(distributionLabel({ mode: "divided", divide: { codersPerUnit: { min: 2 } } })).toBe(
      "Units that still need coders",
    );
    expect(distributionLabel({ mode: "mixed" })).toBe("Mixed");
  });
});
