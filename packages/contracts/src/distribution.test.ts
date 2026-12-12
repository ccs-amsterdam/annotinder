import { describe, expect, it } from "vitest";
import {
  DistributionSchema,
  agreementCandidates,
  DEFAULT_DISTRIBUTION,
  ownUnitsProblem,
  distributionProblems,
  loopsWithoutAgreement,
  divideRule,
} from "./distribution.js";

const nominal = { type: "nominal", question: "?", options: [{ value: "a" }, { value: "b" }] };
const question = (name: string, variable: object = nominal) => ({ type: "question", name, variable });
const loop = (id: string, children: object[], extra: object = {}) => ({ type: "unit_loop", id, children, ...extra });
const divided = (until?: { questions: string[] }) => ({
  mode: "divided" as const,
  divide: {
    priority: "random" as const,
    codersPerUnit: { max: 5 },
    ...(until ? { until: { agree: 2, ...until } } : {}),
  },
});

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
    expect(schemaErrors(divided({ questions: ["q"] }))).toEqual([]);
    expect(
      schemaErrors({ mode: "divided", divide: { priority: "random", until: { agree: 2, questions: ["q"] } } }),
    ).toEqual([expect.stringContaining("most coders per unit when coding until coders agree")]);
    expect(
      schemaErrors({ mode: "divided", divide: { priority: "random", codersPerUnit: { min: 3, max: 2 } } }),
    ).toEqual(["The most coders per unit must be at least the coders (or agreeing coders) a unit needs"]);
    expect(
      schemaErrors({ mode: "divided", divide: { priority: "random", unitsPerCoder: { min: 5, max: 2 } } }),
    ).toEqual(["The minimum units per coder can't be more than the maximum"]);
    expect(schemaErrors(divided({ questions: [] }))).toEqual(["Choose the question coders should agree on"]);
    expect(schemaErrors({ mode: "divided", divide: { priority: "batch", batchSize: 10 } })).toEqual([]);
    expect(schemaErrors({ mode: "divided", divide: { priority: "batch", batchSize: 0 } })).not.toEqual([]);
    expect(schemaErrors({ mode: "divided", divide: { priority: "batch", batchSize: 2.5 } })).not.toEqual([]);
    // No default order, and a batch size goes with batches only
    expect(schemaErrors({ mode: "divided", divide: {} })).toEqual([
      "Choose the order units are handed out in: at random, or in batches",
    ]);
    expect(schemaErrors({ mode: "divided", divide: { priority: "batch" } })).toEqual([
      "Set how many units a batch holds (and only for batches)",
    ]);
    expect(schemaErrors({ mode: "divided", divide: { priority: "random", batchSize: 5 } })).toEqual([
      "Set how many units a batch holds (and only for batches)",
    ]);
  });

  it("fills in the defaults of divided units", () => {
    expect(divideRule({ priority: "random" })).toEqual({
      minCoders: 1,
      agreeing: undefined,
      maxCoders: undefined,
      priority: "random",
      batchSize: 1,
      leaseSeconds: 900,
    });
    expect(divideRule({ priority: "batch", batchSize: 5 })).toMatchObject({ priority: "batch", batchSize: 5 });
    expect(
      divideRule({ priority: "random", until: { agree: 3, questions: ["q"] }, codersPerUnit: { max: 5 } }),
    ).toMatchObject({
      minCoders: 3,
      agreeing: 3,
      maxCoders: 5,
    });
  });

  it("gives own units only to coders who sign in and can't sign up", () => {
    expect(distributionProblems({ mode: "own" }, [], { signIn: true })).toEqual([]);
    expect(distributionProblems({ mode: "own" }, [], null)).toEqual([]);
    const open = { open: true, emailDomain: null, maxCoders: null };
    expect(ownUnitsProblem({ signIn: true, signup: open })).toMatch(/turn off signing up/);
    expect(distributionProblems({ mode: "own" }, [], { signIn: false })).toEqual([
      "A set per coder needs coders who sign in: give every coder all units, or units that still need coders",
    ]);
    expect(distributionProblems({ mode: "all" }, [], { signIn: false })).toEqual([]);
  });
});

describe("agreement questions", () => {
  it("are asked of every coder who gets the unit, in the loop the units are drawn in", () => {
    const items = [
      loop("loop_1", [question("q1"), { type: "branch", condition: { script: "true" }, children: [question("q2")] }]),
      loop("loop_2", [question("q3")]),
    ];
    expect(agreementCandidates(items)).toEqual([
      { question: "q1", loop: "loop_1", problem: null },
      { question: "q2", loop: "loop_1", problem: "it is in “Only for some coders”: not every coder is asked it" },
      {
        question: "q3",
        loop: "loop_2",
        problem: "earlier unit questions already go through these units (the units are drawn there)",
      },
    ]);
  });

  it("can be asked per part: the first loop through each part", () => {
    const items = [
      loop("loop_1", [question("q1")], { units: { part: "pre" } }),
      loop("loop_2", [question("q2")], { units: { part: "post" } }),
      loop("loop_3", [question("q3")], { units: { part: "pre" } }),
      // Every part: post and pre are drawn already, other parts aren't
      loop("loop_4", [question("q4")]),
    ];
    expect(agreementCandidates(items).map((c) => [c.question, c.problem === null])).toEqual([
      ["q1", true],
      ["q2", true],
      ["q3", false],
      ["q4", true],
    ]);
  });

  it("need a loop every coder gets, and one categorical answer", () => {
    const items = [
      loop("loop_3", [question("q3", { type: "confirm", question: "?" })], { units: { part: "x" } }),
      loop("loop_1", [question("q1")], { condition: { script: "true" }, units: { part: "y" } }),
      { type: "branch", condition: { script: "true" }, children: [loop("loop_2", [question("q2")])] },
    ];
    expect(agreementCandidates(items).map((c) => c.problem)).toEqual([
      expect.stringContaining("it doesn't have one categorical answer"),
      "its unit questions aren't ones every coder gets (they have a condition or are in “Only for some coders”)",
      "its unit questions aren't ones every coder gets (they have a condition or are in “Only for some coders”)",
    ]);
  });

  it("are checked against the design: candidates only, one per loop", () => {
    const items = [loop("loop_1", [question("q1"), question("q2")]), loop("loop_2", [question("q3")])];
    expect(distributionProblems(divided({ questions: ["q1"] }), items, { signIn: false })).toEqual([]);
    expect(distributionProblems(divided({ questions: ["q1", "q2"] }), items, { signIn: false })).toEqual([
      "'q1' and 'q2' are in the same unit questions: choose one agreement question for each",
    ]);
    expect(distributionProblems(divided({ questions: ["q3"] }), items, { signIn: true })).toEqual([
      "'q3' can't decide when coders agree: earlier unit questions already go through these units (the units are drawn there)",
    ]);
    expect(distributionProblems(divided({ questions: ["nope"] }), items, { signIn: false })).toEqual([
      "The agreement question 'nope' is not an annotation question",
    ]);
  });

  it("warn about loops that draw units without an agreement question; a loop with only test units draws none", () => {
    const items = [
      loop("practice", [question("p1")], { units: { part: "a", coding: false } }),
      loop("loop_a", [question("qa")], { units: { part: "a" } }),
      loop("loop_b", [question("qb")], { units: { part: "b" } }),
      loop("again", [question("qc")], { units: { part: "a" } }),
    ];
    expect(agreementCandidates(items).map((c) => [c.question, c.problem === null])).toEqual([
      ["qa", true],
      ["qb", true],
      ["qc", false],
    ]);
    expect(loopsWithoutAgreement(divided({ questions: ["qa"] }), items)).toEqual(["loop_b"]);
    expect(loopsWithoutAgreement(divided({ questions: ["qa", "qb"] }), items)).toEqual([]);
    // Without agreement, no questions needed
    expect(loopsWithoutAgreement(divided(), items)).toEqual([]);
    expect(distributionProblems(divided({ questions: [] }), items, { signIn: false })).toEqual([
      "Choose the question coders agree on",
    ]);
  });
});
