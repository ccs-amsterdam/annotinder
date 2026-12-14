import { describe, expect, it } from "vitest";
import {
  DistributionSchema,
  DEFAULT_DISTRIBUTION,
  ownUnitsProblem,
  distributionProblems,
  divideRule,
} from "./distribution.js";


/** The schema's messages for a distribution. */
const schemaErrors = (value: unknown) => {
  const result = DistributionSchema.safeParse(value);
  return result.success ? [] : result.error.issues.map((i) => i.message);
};

describe("a study's distribution", () => {
  it("starts as all units", () => {
    expect(DEFAULT_DISTRIBUTION).toEqual({ mode: "all" });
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

  it("gives own units only to coders who sign in and can't sign up", () => {
    expect(distributionProblems({ mode: "own" }, { signIn: true })).toEqual([]);
    expect(distributionProblems({ mode: "own" }, null)).toEqual([]);
    const open = { open: true, emailDomain: null, maxCoders: null };
    expect(ownUnitsProblem({ signIn: true, signup: open })).toMatch(/turn off signing up/);
    expect(distributionProblems({ mode: "own" }, { signIn: false })).toEqual([
      "A set per coder needs coders who sign in: give every coder all units, or units that still need coders",
    ]);
    expect(distributionProblems({ mode: "all" }, { signIn: false })).toEqual([]);
  });
});
