import { z } from "zod";
import { SafeNameSchema } from "./common.js";
import { joinSignup, type Join } from "./join.js";
import { forEachItem, holdsCoderItems, loopKey } from "./design/walk.js";
import { supportsAgreement } from "./design/unitLoop.js";
import type { AnyVariableType } from "./design/variableTypes.js";

// Which units a coder gets (docs/architecture.md §6): a study setting in
// Settings, not part of the design. Every coder has one list of units: all
// units, their own units (the units of their `coder_set`), or units that
// still need coders, divided while they code (`CoderResponse.distribution`).
// The study's setting is one way, which every coder gets, or Mixed: coders
// who are in keep their way, and new coders get the way chosen when adding
// them or the way of the link they joined by. An experiment that selects
// units narrows the list to the coder's condition, and a unit loop shows
// one part of it (unitLoop.ts). Saved as a draft; deploying applies it.

/**
 * How units are divided (`mode: "divided"`): drawn while coders code, per
 * part and counted per condition. A unit is done once `codersPerUnit.min`
 * coders coded it, or with `until`, once `until.agree` coders gave the same
 * answer to the agreement question asked in that part (`until.questions`,
 * at most one per loop, `agreementCandidates`). A unit is never handed to
 * more than `codersPerUnit.max` coders (except to a coder below
 * `unitsPerCoder.min`). Each coder gets at most `unitsPerCoder.max` units
 * per part (besides the test units).
 */
export const DivideSchema = z
  .strictObject({
    codersPerUnit: z
      .strictObject({ min: z.number().int().min(1).optional(), max: z.number().int().min(1).optional() })
      .optional(),
    until: z
      .strictObject({
        agree: z.number().int().min(2),
        questions: z.array(SafeNameSchema).min(1, "Choose the question coders should agree on").max(20),
      })
      .optional(),
    unitsPerCoder: z
      .strictObject({ min: z.number().int().positive().optional(), max: z.number().int().positive().optional() })
      .optional(),
    /**
     * The order units are handed out in, always at random (the same random
     * order for every coder of a part): `random`: the least-coded units
     * first, so every unit gets coded before any is done; least biased,
     * but units are done only near the end. `batch`: a rolling batch of the
     * next `batchSize` units that aren't done, least coded first; a done
     * unit makes room for the next, so units are done along the way and
     * stopping early leaves at most about `batchSize` half-coded units.
     * No default: the researchers choose.
     */
    priority: z.enum(["random", "batch"], {
      error: "Choose the order units are handed out in: at random, or in batches",
    }),
    /** With `batch` (required there): how many units the batch holds. */
    batchSize: z.number().int().positive().optional(),
    /** A unit handed to a coder is reserved for them this long (default 900), then others may get it too. */
    leaseSeconds: z.number().int().positive().optional(),
  })
  .refine((c) => (c.priority === "batch") === (c.batchSize !== undefined), {
    message: "Set how many units a batch holds (and only for batches)",
    path: ["batchSize"],
  })
  .refine((c) => !c.until || c.codersPerUnit?.max !== undefined, {
    message:
      "Set the most coders per unit when coding until coders agree (otherwise a unit nobody agrees on is coded forever)",
    path: ["codersPerUnit", "max"],
  })
  .refine(
    (c) => c.codersPerUnit?.max === undefined || c.codersPerUnit.max >= (c.until?.agree ?? c.codersPerUnit.min ?? 1),
    {
      message: "The most coders per unit must be at least the coders (or agreeing coders) a unit needs",
      path: ["codersPerUnit", "max"],
    },
  )
  .refine((c) => !c.until || c.codersPerUnit?.min === undefined, {
    message: "Until coders agree, a unit is done when they agree: leave out the minimum coders per unit",
    path: ["codersPerUnit", "min"],
  })
  .refine(
    (c) =>
      c.unitsPerCoder?.min === undefined ||
      c.unitsPerCoder.max === undefined ||
      c.unitsPerCoder.min <= c.unitsPerCoder.max,
    { message: "The minimum units per coder can't be more than the maximum", path: ["unitsPerCoder", "min"] },
  );
export type Divide = z.infer<typeof DivideSchema>;

/**
 * Which units coders get: one way for every coder, `all` units, their
 * `own` units (coders who sign in: the units of their coder set), or
 * `divided` while coding (units that still need coders: a unit's codings
 * count whoever made them); or `mixed`: each coder their own way, chosen
 * per coder and per link, with one set of numbers for every coder who gets
 * units that still need coders (`divide`; left out: none can).
 */
export const DistributionSchema = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("all") }),
  z.strictObject({ mode: z.literal("own") }),
  z.strictObject({ mode: z.literal("divided"), divide: DivideSchema }),
  z.strictObject({ mode: z.literal("mixed"), divide: DivideSchema.optional() }),
]);
export type Distribution = z.infer<typeof DistributionSchema>;
/** One coder's way of getting units. */
export const DistributionModeSchema = z.enum(["all", "own", "divided"]);
export type DistributionMode = z.infer<typeof DistributionModeSchema>;

/** What a study starts with: every coder all units. */
export const DEFAULT_DISTRIBUTION: Distribution = { mode: "all" };

/** The way every new coder gets: the study's one way (null: Mixed, the way comes with the coder or the link). */
export const oneWay = (distribution: Distribution): DistributionMode | null =>
  distribution.mode === "mixed" ? null : distribution.mode;

/** How units that still need coders are divided: the numbers of a divided or a Mixed distribution (undefined: none). */
export const distributionDivide = (distribution: Distribution): Divide | undefined =>
  distribution.mode === "divided" || distribution.mode === "mixed" ? distribution.divide : undefined;

/**
 * Body of `PUT /study/:studyId/distribution`: the draft. One way can be
 * saved only while no coder who is in gets units another way
 * (`DistributionResponse.inUse`; 409 `coders_other_way` otherwise): once
 * coders are in, the change is to Mixed.
 */
export const DistributionWriteSchema = z.object({
  distribution: DistributionSchema,
});
export type DistributionWrite = z.infer<typeof DistributionWriteSchema>;

/**
 * `GET /study/:studyId/distribution`: the draft (what deploying applies),
 * the deployed one (null: not deployed), and the ways of getting units the
 * coders who are in have (`inUse`: coders who aren't blocked and can still
 * continue; empty before the first deploy).
 */
export const DistributionResponseSchema = z.object({
  draft: DistributionSchema,
  deployed: DistributionSchema.nullable(),
  inUse: z.array(DistributionModeSchema),
});
export type DistributionResponse = z.infer<typeof DistributionResponseSchema>;

/** Whether one way can be chosen while the coders who are in have these ways: only theirs, or any while none is in. */
export const oneWayOpen = (mode: DistributionMode, inUse: readonly DistributionMode[]): boolean =>
  inUse.every((way) => way === mode);

/** A divided distribution's numbers with their defaults filled in, as the server hands units out. */
export function divideRule(divide: Divide) {
  return {
    minCoders: divide.until?.agree ?? divide.codersPerUnit?.min ?? 1,
    agreeing: divide.until?.agree,
    maxCoders: divide.codersPerUnit?.max,
    priority: divide.priority,
    batchSize: divide.batchSize ?? 1,
    leaseSeconds: divide.leaseSeconds ?? 900,
  };
}
export type DivideRule = ReturnType<typeof divideRule>;

/** A question that could decide when coders agree, and why it can't (null: it can). */
export interface AgreementCandidate {
  question: string;
  /** The unit loop it is in. */
  loop: string;
  problem: string | null;
}

type RawItem = {
  type?: unknown;
  id?: unknown;
  name?: unknown;
  condition?: unknown;
  children?: unknown;
  variable?: unknown;
};
type RawLoop = RawItem & { units?: { part?: unknown; coding?: unknown } };

/** A unit loop with coding units, and whether it is the first through some of them (it draws them). */
interface LoopDraw {
  loop: RawLoop;
  /** Not every coder gets it: it has a condition or is in a branch. */
  conditional: boolean;
  draws: boolean;
}

/**
 * The unit loops with coding units, in design order. A loop draws units
 * when no earlier one goes through the same part, or every part (with
 * divided units, a coder draws a part's units in the first loop through
 * it). A loop with only test units (`coding: false`) draws nothing.
 */
function loopDraws(items: readonly unknown[]): LoopDraw[] {
  const draws: LoopDraw[] = [];
  forEachItem<RawItem>(items, (item, path) => {
    if (item.type === "unit_loop") {
      const loop = item as RawLoop;
      if (loop.units?.coding === false) return "skip";
      const part = loop.units?.part;
      const covered = draws.some((d) => d.loop.units?.part === undefined || d.loop.units.part === part);
      draws.push({ loop, conditional: path.length > 1 || loop.condition !== undefined, draws: !covered });
    }
    if (!holdsCoderItems(item)) return "skip";
  });
  return draws;
}

/**
 * The questions "until coders agree" could use (contracts `DivideSchema`),
 * with what keeps each from it. A unit is drawn and answered in the same
 * loop, so the question must be:
 * - in a loop that draws units (`loopDraws`): the first that goes through
 *   a part, with coding units, a loop every coder gets (not in a branch, no
 *   condition);
 * - asked of everyone who gets the unit: not in a branch inside the loop;
 * - one categorical answer (`supportsAgreement`).
 */
export function agreementCandidates(items: readonly unknown[]): AgreementCandidate[] {
  return loopDraws(items).flatMap(({ loop, conditional, draws }) => {
    const loopProblem = conditional
      ? "its unit questions aren't ones every coder gets (they have a condition or are in “Only for some coders”)"
      : !draws
        ? "earlier unit questions already go through these units (the units are drawn there)"
        : null;
    return loopQuestions(loop.children).map(({ name, variable, inBranch }) => ({
      question: name,
      loop: loopKey(loop),
      problem:
        loopProblem ??
        (inBranch
          ? "it is in “Only for some coders”: not every coder is asked it"
          : !supportsAgreement(variable)
            ? "it doesn't have one categorical answer (nominal without multiple answers, ordinal or swipe)"
            : null),
    }));
  });
}

/** A loop's questions, and whether each is inside a branch of the loop. */
function loopQuestions(children: unknown): { name: string; variable: AnyVariableType; inBranch: boolean }[] {
  const found: { name: string; variable: AnyVariableType; inBranch: boolean }[] = [];
  forEachItem<RawItem>(Array.isArray(children) ? children : [], (item, path) => {
    if (item.type === "branch") return;
    if (typeof item.name === "string" && item.variable && typeof item.variable === "object")
      found.push({ name: item.name, variable: item.variable as AnyVariableType, inBranch: path.length > 1 });
    return "skip";
  });
  return found;
}

/** Why new coders can't each have a set of their own with this way of joining (null: they can). */
export function ownUnitsProblem(join: Join | null): string | null {
  if (join?.signIn === false)
    return "A set per coder needs coders who sign in: give every coder all units, or units that still need coders";
  if (joinSignup(join).open)
    return "A set per coder needs coders you add yourself: turn off signing up, or choose another way of getting units";
  return null;
}

/**
 * What is wrong with a distribution for a design and a way of joining: own
 * units need sign-in without sign-up (`ownUnitsProblem`); each agreement
 * question must be a candidate (`agreementCandidates`), at most one per loop.
 */
export function distributionProblems(
  distribution: Distribution,
  items: readonly unknown[],
  join: Join | null,
): string[] {
  if (distribution.mode === "own") return [ownUnitsProblem(join)].filter((p): p is string => p !== null);
  const divide = distributionDivide(distribution);
  if (!divide) return [];
  const chosen = divide.until?.questions ?? [];
  const candidates = agreementCandidates(items);
  const problems: string[] = [];
  const loops = new Map<string, string>();
  for (const question of chosen) {
    const found = candidates.find((c) => c.question === question);
    if (!found) problems.push(`The agreement question '${question}' is not an annotation question`);
    else if (found.problem) problems.push(`'${question}' can't decide when coders agree: ${found.problem}`);
    else if (loops.has(found.loop))
      problems.push(
        `'${loops.get(found.loop)}' and '${question}' are in the same unit questions: choose one agreement question for each`,
      );
    else loops.set(found.loop, question);
  }
  if (divide.until?.questions.length === 0) problems.push("Choose the question coders agree on");
  return problems;
}

/**
 * Until coders agree: the loops that draw units (`loopDraws`) without an
 * agreement question. There a unit is done once `until.agree` coders coded
 * it, agreeing or not (a warning: e.g. a loop with only span questions).
 */
export function loopsWithoutAgreement(distribution: Distribution, items: readonly unknown[]): string[] {
  const until = distributionDivide(distribution)?.until;
  if (!until) return [];
  const chosen = new Set(until.questions);
  const withQuestion = new Set(agreementCandidates(items).flatMap((c) => (chosen.has(c.question) ? [c.loop] : [])));
  return loopDraws(items).flatMap(({ loop, draws }) =>
    draws && !withQuestion.has(loopKey(loop)) ? [loopKey(loop)] : [],
  );
}
