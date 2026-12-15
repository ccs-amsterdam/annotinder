import { WrittenDesignFormatSchema } from "./design/format.js";
import { formatSettings, upgradeWrittenDesign, type WrittenDesign } from "./design/upgrade.js";
import { z } from "zod";
import { DraftItemsSchema } from "./design/designVersion.js";
import { PublicInfoSchema, SessionSpecSchema } from "./design/session.js";
import { StudyKindSchema } from "./studyKind.js";
import { ParticipantParamSchema } from "./design/session.js";
import { UnitDataSchema } from "./common.js";
import { StudyNameSchema } from "./study.js";
import { SetNameSchema } from "./sets.js";
import { UnitsSpecSchema } from "./unitFields.js";
import { CoderEmailSchema, CoderNameSchema } from "./coder.js";
import { DistributionSchema } from "./distribution.js";

/** A recipe's design: its first design version. */
const RecipeDesignSchema = z.object({
  /** The design format the items are in, as in a design file. Left out: the current one. */
  formatVersion: WrittenDesignFormatSchema,
  note: z.string().max(1000).optional(),
  public: PublicInfoSchema.optional(),
  session: SessionSpecSchema.optional(),
  /**
   * The unit fields, declared (types, descriptions), as in a design file. Fields the units have that aren't
   * declared are added as with an upload; the units' values must fit.
   * Without it, the fields are read from the units.
   */
  units: UnitsSpecSchema.optional(),
  items: DraftItemsSchema,
});

/**
 * A recipe: everything a new study starts with, in one document
 * (docs/examples.md). Example studies are recipes (with example
 * answers), importing a design file makes one, and later templates will be
 * recipes without units. `POST /study/from-recipe` makes a study from it in
 * one transaction; afterwards it is an ordinary study. Its links follow from
 * its design once deployed.
 */
export const RecipeSchema = z.object({
  /** The new study's name. */
  name: StudyNameSchema,
  /** Units: your id, and the fields (the first unit's fields are the study's, as with an upload). */
  units: z.array(z.object({ id: z.string().min(1), data: UnitDataSchema })).default([]),
  /** The coders the researchers add, by email address, each with a name or without: `coder_set` names only these (by address; the study gets their ids). */
  coders: z.array(z.object({ email: CoderEmailSchema, name: CoderNameSchema.optional() })).default([]),
  /** The columns with a role (`coder_set`, `test_set`, ...) and a crowd's group sets, stored as sets, by the units' ids (a set's units in order; `ordered`: that order was given). */
  sets: z
    .array(
      z.object({
        column: z.string().min(1),
        sets: z.array(
          z.object({ name: SetNameSchema, units: z.array(z.string()), ordered: z.boolean().default(false) }),
        ),
      }),
    )
    .default([]),
  /**
   * The first design version: a draft, or deployed with `deploy` (then it
   * must pass validation). A design of an older `formatVersion` is
   * converted to the current one first (design/upgrade.ts).
   */
  design: z.preprocess<unknown, typeof RecipeDesignSchema, z.input<typeof RecipeDesignSchema>>(
    upgradeWrittenDesign,
    RecipeDesignSchema,
  ),
  /** Who the coders are: a team or a crowd (the study's `kind`). */
  kind: StudyKindSchema,
  /** A crowd's link carries a participant id (the study's `participantParam`). */
  participantParam: ParticipantParamSchema.optional(),
  /** The most coders the study takes (the study's `maxCoders`). */
  maxCoders: z.number().int().positive().optional(),
  /** Which units coders get (contracts distribution.ts); left out: the kind's default (`defaultDistribution`). */
  distribution: DistributionSchema.optional(),
  /** Deploy the design, so coders can start right away (examples). Default: a draft. */
  deploy: z.boolean().default(false),
});
export type Recipe = z.infer<typeof RecipeSchema>;
export type RecipeInput = z.input<typeof RecipeSchema>;

/**
 * A recipe whose design is of an older format, with what that design said
 * that is the study's now (`formatSettings`: who codes, the distribution)
 * where the recipe leaves it out: for `z.preprocess` before `RecipeSchema`.
 */
export function withFormatSettings(raw: unknown): unknown {
  const recipe = raw as { design?: { formatVersion?: unknown; items?: unknown } } | null;
  const design = recipe?.design;
  if (typeof design?.formatVersion !== "number" || !Array.isArray(design.items)) return raw;
  return { ...formatSettings(design as WrittenDesign, design.formatVersion), ...(raw as object) };
}
