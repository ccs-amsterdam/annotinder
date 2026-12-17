import { z } from "zod";
import { IdSchema, UnitDataSchema } from "./common.js";
import { VariableValueSchema } from "./variableValue.js";
import { UnitFieldSchema } from "./unitFields.js";
import { SetCellSchema } from "./sets.js";

/** Full unit as returned by the server. */
export const UnitResponseSchema = z.object({
  id: IdSchema,
  externalId: z.string(),
  data: UnitDataSchema,
  /**
   * A coder answered about this unit. It can still be replaced (with
   * `overwriteCoded`): what coders saw is kept as unit versions.
   */
  coded: z.boolean(),
  /** Coders get this unit (it has a current version). A coded or deployed unit is removed, not deleted. */
  deployed: z.boolean(),
});
export type UnitResponse = z.infer<typeof UnitResponseSchema>;

/** `GET /units/page`: one page of units with their data, and how many there are in all. */
export const UnitPageSchema = z.object({
  total: z.number().int().nonnegative(),
  units: z.array(UnitResponseSchema),
});
export type UnitPage = z.infer<typeof UnitPageSchema>;

/** Lightweight listing entry, e.g. for `GET /units` sync checks. */
export const UnitMetaSchema = z.object({
  id: IdSchema,
  externalId: z.string(),
  /** A content hash, so a client can detect whether a cached copy is stale. */
  hash: z.string(),
  /** A coder answered about this unit (see `UnitResponseSchema`). */
  coded: z.boolean(),
  /** Coders get this unit (see `UnitResponseSchema`). */
  deployed: z.boolean(),
});
export type UnitMeta = z.infer<typeof UnitMetaSchema>;

/** Body for `POST /units/restore`: removed units to put back in the draft. */
export const UnitsRestoreBodySchema = z.object({
  ids: z.array(IdSchema).min(1).max(1000),
});
export type UnitsRestoreBody = z.infer<typeof UnitsRestoreBodySchema>;

export const UnitCreateSchema = z.object({
  externalId: z.string().min(1),
  data: UnitDataSchema,
  /**
   * The unit's cells in set columns (a role column, or a crowd's group set
   * it has): each replaces the unit's sets in that column of the draft.
   * Not unit data.
   */
  sets: z.record(z.string(), SetCellSchema).optional(),
});
export type UnitCreate = z.infer<typeof UnitCreateSchema>;

/** Body for `POST /units` -- bulk create. */
export const UnitsCreateBodySchema = z.object({
  /** Replace units with the same external id (not coded ones, unless `overwriteCoded`). */
  overwrite: z.boolean().optional(),
  /**
   * Also replace units that were coded. Their answers stay, pointing to the
   * unit version their coder saw; spans may no longer fit the new text.
   */
  overwriteCoded: z.boolean().optional(),
  units: z.array(UnitCreateSchema).max(200),
  /**
   * Types for new columns that their values can't tell: a column of links
   * as `image`, `audio` or `video` (every value must be one). Otherwise a new
   * column's type comes from its values, and a field the study has keeps its type.
   */
  fields: z.array(UnitFieldSchema).max(500).optional(),
});
export type UnitsCreateBody = z.infer<typeof UnitsCreateBodySchema>;

/**
 * A unit as delivered to a coder mid-annotation: includes this coder's
 * existing variable values for the unit (so the client can resume/show
 * prior answers), but never other coders' data.
 */
export const CoderUnitResponseSchema = z.object({
  id: IdSchema,
  externalId: z.string(),
  /** Only the fields the design uses (`shownUnitFields`). */
  data: UnitDataSchema,
  variables: z.record(z.string(), VariableValueSchema),
  /** A test unit (practice, check, overlap): “Stop this unit” items don't apply to it. */
  ignoresStops: z.literal(true).optional(),
  /**
   * A practice unit's checks (docs/architecture.md §6.2), for the browser: per
   * question the unit's right answer (the cell of its answer column,
   * answerKey.ts) and its message template; the loop's message template;
   * whether coders must answer again until right.
   */
  practice: z
    .object({
      retry: z.boolean(),
      message: z.string().optional(),
      questions: z.record(z.string(), z.object({ key: z.string(), message: z.string().optional() })),
    })
    .optional(),
});
export type CoderUnitResponse = z.infer<typeof CoderUnitResponseSchema>;
