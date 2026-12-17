import { z } from "zod";
import type { StudyKind } from "./studyKind.js";

// Which units the coders get (docs/architecture.md §6): a study setting on
// the Coders page, not part of the design. The study has one way, which
// every coder gets: all units, their own units (the units of their
// `coder_set`), or units that still need coders, divided while they code.
// A crowd's group sets narrow the list to the coder's groups (groups.ts),
// and a unit loop shows one part of it (unitLoop.ts). Saved as a draft;
// deploying applies it.

/**
 * How units are divided (`mode: "divided"`): drawn while coders code, per
 * part and per combination of groups. A unit needs `codersPerUnit.min` coders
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
 * Which units the coders get, one way for the whole study: `all` units
 * (a crowd: everyone codes all units), `own` (a team: the researchers
 * assign them, each coder the units of their coder set; `codersPerUnit`,
 * default 1: how many coders a unit gets at most when assigning, see
 * assignUnits.ts) or `divided`
 * (automatically, while coders code: units that still need coders, a
 * unit's codings count whoever made them). It can change while the study
 * runs (`STUDY_KIND_MODES`: which ways a study's kind has).
 */
/** The most coders the researchers assign a unit to (`own`): the Coders page counts units per number of coders up to it. */
export const MAX_OWN_CODERS_PER_UNIT = 1000;

export const DistributionSchema = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("all") }),
  z.strictObject({
    mode: z.literal("own"),
    codersPerUnit: z.number().int().min(1).max(MAX_OWN_CODERS_PER_UNIT).optional(),
  }),
  z.strictObject({ mode: z.literal("divided"), divide: DivideSchema }),
]);
export type Distribution = z.infer<typeof DistributionSchema>;
export type DistributionMode = Distribution["mode"];

/** The ways of getting units each kind of study has: a team's coders are assigned units or get them divided; a crowd's all, or divided. */
export const STUDY_KIND_MODES: Record<StudyKind, readonly DistributionMode[]> = {
  team: ["own", "divided"],
  crowd: ["all", "divided"],
};

/** What a new study of this kind starts with: a team, "I assign them"; a crowd, everyone all units. */
export const defaultDistribution = (kind: StudyKind): Distribution => ({ mode: kind === "team" ? "own" : "all" });

/** Why a distribution doesn't fit a study of this kind (null: it does). */
export function distributionProblem(distribution: Distribution, kind: StudyKind): string | null {
  if (STUDY_KIND_MODES[kind].includes(distribution.mode)) return null;
  return kind === "team"
    ? "A team's coders get the units you assign them, or units divided automatically"
    : "A crowd's coders get all units, or units divided automatically";
}

/** How many coders the researchers assign a unit to (`own`): 1 unless set. */
export const ownCodersPerUnit = (distribution: Distribution): number =>
  distribution.mode === "own" ? (distribution.codersPerUnit ?? 1) : 1;

/** The numbers units that still need coders start with: one coder per unit, one window of all units. */
export const DEFAULT_DIVIDE: Divide = { codersPerUnit: { min: 1 } };

/** How units that still need coders are divided: the numbers of a divided distribution (undefined: none). */
export const distributionDivide = (distribution: Distribution): Divide | undefined =>
  distribution.mode === "divided" ? distribution.divide : undefined;

/**
 * Body of `PUT /study/:studyId/distribution`: the draft, which deploying
 * applies. It must fit the study's kind (400, `distributionProblem`).
 */
export const DistributionWriteSchema = z.object({
  distribution: DistributionSchema,
});
export type DistributionWrite = z.infer<typeof DistributionWriteSchema>;

/**
 * `GET /study/:studyId/distribution`: the draft (what deploying applies),
 * the deployed one (null: not deployed), and whether the Coders page is set
 * up (`setUp`): a distribution was saved. A new study isn't, and its draft
 * is the kind's default (`defaultDistribution`) until then.
 */
export const DistributionResponseSchema = z.object({
  draft: DistributionSchema,
  deployed: DistributionSchema.nullable(),
  setUp: z.boolean(),
});
export type DistributionResponse = z.infer<typeof DistributionResponseSchema>;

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
