import { z } from "zod";
import { joinSignup, type Join } from "./join.js";

// Which units a coder gets (docs/architecture.md §6): a study setting in
// Settings, not part of the design. Every coder has one list of units: all
// units, their own units (the units of their `coder_set`), or units that
// still need coders, divided while they code (`CoderResponse.distribution`).
// The study's setting is one way, which every coder gets, or Mixed: coders
// who are in keep their way, and new coders get the way chosen when adding
// them or the way of the link they joined by. Random groups whose groups
// get the units of condition sets narrow the list to the coder's groups,
// and a unit loop shows one part of it (unitLoop.ts). Saved as a draft;
// deploying applies it.

/**
 * How units are divided (`mode: "divided"`): drawn while coders code, per
 * part and counted per condition. A unit needs `codersPerUnit.min` coders
 * (default 1). Units go out in one random order, from a rolling window: the
 * first `batchSize` units that still need coders (left out: all of them).
 * Once no unit needs coders, coders get units up to `codersPerUnit.max`,
 * the least coded first (without a max, a unit that has its coders is
 * done). A unit is never handed to more than `codersPerUnit.max` coders
 * (except to a coder below `unitsPerCoder.min`). Each coder gets at most
 * `unitsPerCoder.max` units per part (besides the test units). When a unit
 * is done otherwise (coders agree, it is irrelevant) is the design's:
 * "Stop this unit" items (design/stop.ts).
 */
export const DivideSchema = z
  .strictObject({
    codersPerUnit: z
      .strictObject({ min: z.number().int().min(1).optional(), max: z.number().int().min(1).optional() })
      .optional(),
    unitsPerCoder: z
      .strictObject({ min: z.number().int().positive().optional(), max: z.number().int().positive().optional() })
      .optional(),
    /**
     * How many units the window holds: the first units, in the queue's
     * random order, that still need coders. A unit that has its coders
     * makes room for the next, so units are done along the way and
     * stopping early leaves about this many half-coded units. Left out:
     * one window of all units, so every unit gets its first coder before
     * any gets a second.
     */
    batchSize: z.number().int().positive().optional(),
    /** A unit handed to a coder is reserved for them this long (default 900), then others may get it too. */
    leaseSeconds: z.number().int().positive().optional(),
  })
  .refine((c) => c.codersPerUnit?.max === undefined || c.codersPerUnit.max >= (c.codersPerUnit.min ?? 1), {
    message: "The most coders per unit must be at least the coders a unit needs",
    path: ["codersPerUnit", "max"],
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

/** The numbers units that still need coders start with: one coder per unit, one window of all units. */
export const DEFAULT_DIVIDE: Divide = { codersPerUnit: { min: 1 } };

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
    minCoders: divide.codersPerUnit?.min ?? 1,
    maxCoders: divide.codersPerUnit?.max,
    batchSize: divide.batchSize,
    leaseSeconds: divide.leaseSeconds ?? 900,
  };
}
export type DivideRule = ReturnType<typeof divideRule>;

/** Why new coders can't each have a set of their own with this way of joining (null: they can). */
export function ownUnitsProblem(join: Join | null): string | null {
  if (join?.signIn === false)
    return "A set per coder needs coders who sign in: give every coder all units, or units that still need coders";
  if (joinSignup(join).open)
    return "A set per coder needs coders you add yourself: turn off signing up, or choose another way of getting units";
  return null;
}

/** What is wrong with a distribution for a way of joining: own units need sign-in without sign-up (`ownUnitsProblem`). */
export function distributionProblems(distribution: Distribution, join: Join | null): string[] {
  if (distribution.mode !== "own") return [];
  return [ownUnitsProblem(join)].filter((p): p is string => p !== null);
}
