import { describe, expect, it } from "vitest";
import {
  DistributionSchema,
  defaultDistribution,
  distributionProblem,
  divideRule,
  MAX_OWN_CODERS_PER_UNIT,
  ownCodersPerUnit,
} from "./distribution.js";

/** The schema's messages for a distribution. */
const schemaErrors = (value: unknown) => {
  const result = DistributionSchema.safeParse(value);
  return result.success ? [] : result.error.issues.map((i) => i.message);
};

describe("a study's distribution", () => {
  it("starts as the kind of study says: a team's assigned, a crowd's all units", () => {
    expect(defaultDistribution("team")).toEqual({ mode: "own" });
    expect(defaultDistribution("crowd")).toEqual({ mode: "all" });
  });

  it("keeps a team's coders per unit with the way the researchers assign units", () => {
    expect(schemaErrors({ mode: "own", codersPerUnit: 2 })).toEqual([]);
    expect(schemaErrors({ mode: "own", codersPerUnit: 0 })).not.toEqual([]);
    expect(schemaErrors({ mode: "own", codersPerUnit: MAX_OWN_CODERS_PER_UNIT })).toEqual([]);
    expect(schemaErrors({ mode: "own", codersPerUnit: MAX_OWN_CODERS_PER_UNIT + 1 })).not.toEqual([]);
    expect(ownCodersPerUnit({ mode: "own" })).toBe(1);
    expect(ownCodersPerUnit({ mode: "own", codersPerUnit: 3 })).toBe(3);
  });

  it("checks the numbers of divided units", () => {
    expect(schemaErrors({ mode: "divided", divide: { codersPerUnit: { min: 2, max: 5 } } })).toEqual([]);
    expect(schemaErrors({ mode: "divided", divide: { codersPerUnit: { min: 3, max: 2 } } })).toEqual([
      "The most coders per unit must be at least the coders a unit needs",
    ]);
    // When coders agree is the design's (a stop item), not a number here
    expect(schemaErrors({ mode: "divided", divide: { until: { agree: 2, questions: ["q"] } } })).not.toEqual([]);
    expect(schemaErrors({ mode: "divided", divide: { unitsPerCoder: { min: 5, max: 2 } } })).toEqual([
      "The minimum units per coder can't be more than the maximum",
    ]);
    expect(schemaErrors({ mode: "divided", divide: { batchSize: 10 } })).toEqual([]);
    expect(schemaErrors({ mode: "divided", divide: { batchSize: 0 } })).not.toEqual([]);
    expect(schemaErrors({ mode: "divided", divide: { batchSize: 2.5 } })).not.toEqual([]);
    // Every number has a default; the order is no setting
    expect(schemaErrors({ mode: "divided", divide: {} })).toEqual([]);
    expect(schemaErrors({ mode: "divided", divide: { priority: "random" } })).not.toEqual([]);
  });

  it("fills in the defaults of divided units", () => {
    expect(divideRule({})).toEqual({
      minCoders: 1,
      maxCoders: undefined,
      batchSize: undefined,
      leaseSeconds: 900,
    });
    expect(divideRule({ batchSize: 5 })).toMatchObject({ batchSize: 5 });
    expect(divideRule({ codersPerUnit: { min: 3, max: 5 } })).toMatchObject({ minCoders: 3, maxCoders: 5 });
  });

  it("fits the kind of study: a team's assigned or divided, a crowd's all or divided", () => {
    const divided = { mode: "divided" as const, divide: {} };
    expect(distributionProblem({ mode: "own" }, "team")).toBeNull();
    expect(distributionProblem(divided, "team")).toBeNull();
    expect(distributionProblem({ mode: "all" }, "team")).toMatch(/assign/);
    expect(distributionProblem({ mode: "all" }, "crowd")).toBeNull();
    expect(distributionProblem(divided, "crowd")).toBeNull();
    expect(distributionProblem({ mode: "own" }, "crowd")).toMatch(/all units/);
  });
});
