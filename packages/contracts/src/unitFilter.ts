import { z } from "zod";

// A filter on the units' columns (the Units page, docs/plans/units-as-data.md
// §7): conditions that must all hold, done by the server. `equals` compares
// a value as text (`""`: no value), `contains` finds text in it (ignoring
// case), `range` takes number values from `min` to `max` (both included).

const FieldSchema = z.string().min(1).max(64);

export const UnitConditionSchema = z.discriminatedUnion("op", [
  z.object({ field: FieldSchema, op: z.literal("equals"), value: z.string().max(1000) }),
  z.object({ field: FieldSchema, op: z.literal("contains"), value: z.string().min(1).max(1000) }),
  z
    .object({ field: FieldSchema, op: z.literal("range"), min: z.number().optional(), max: z.number().optional() })
    .refine((c) => c.min !== undefined || c.max !== undefined, "A range needs a lowest or a highest value"),
]);
export type UnitCondition = z.infer<typeof UnitConditionSchema>;

/** The conditions a unit must all meet. */
export const UnitFilterSchema = z.array(UnitConditionSchema).max(10);
export type UnitFilter = z.infer<typeof UnitFilterSchema>;

/** The filter as a query parameter (`filter`, JSON), e.g. of `GET /units/page`. */
export const unitFilterParam = (filter: UnitFilter): string => JSON.stringify(filter);

/** Reads the `filter` query parameter. */
export const UnitFilterParamSchema = z
  .string()
  .transform((text, ctx) => {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      ctx.addIssue({ code: "custom", message: "filter: not JSON" });
      return z.NEVER;
    }
  })
  .pipe(UnitFilterSchema);

/** A condition as people read it: `topic = sport`, `text contains vote`, `year 2000–2010`. */
export function conditionText(c: UnitCondition): string {
  if (c.op === "equals") return c.value === "" ? `${c.field} is empty` : `${c.field} = ${c.value}`;
  if (c.op === "contains") return `${c.field} contains ${c.value}`;
  if (c.min !== undefined && c.max !== undefined) return `${c.field} ${c.min}–${c.max}`;
  return c.min !== undefined ? `${c.field} ≥ ${c.min}` : `${c.field} ≤ ${c.max}`;
}
