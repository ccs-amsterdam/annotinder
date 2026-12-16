import { z } from "zod";
import { IdSchema, type UnitDataValue } from "./common.js";
import { SetNameSchema, seededShuffle } from "./sets.js";
import { UnitFilterSchema } from "./unitFilter.js";
import { MAX_CODERS_PER_REQUEST } from "./coder.js";

// Dividing units over sets (the Units page's one dialog, docs/plans/
// units-as-data.md §7): over coders (a team's coder set), groups (a crowd's
// group set) or parts (the part set). Which units: all, some by id (a
// selection) or those a filter finds. Order by: columns that give the units
// their order (the sets are then ordered); without, they are shuffled.
// Stratify by: columns whose values spread as evenly as possible over the
// sets, so each set gets the same mix. Several columns stratify by their
// combinations.

/** Which units are divided. */
export const DivideWhichSchema = z.discriminatedUnion("from", [
  z.object({ from: z.literal("all") }),
  z.object({ from: z.literal("ids"), ids: z.array(IdSchema).min(1).max(1_000_000) }),
  z.object({ from: z.literal("filter"), filter: UnitFilterSchema }),
]);
export type DivideWhich = z.infer<typeof DivideWhichSchema>;

const ColumnsSchema = z.array(z.string().min(1).max(64)).max(5);

/**
 * Body of `POST /study/:studyId/sets/:group/divide`: the units, divided
 * over `sets` (for `coder_set` the coders' ids). `perUnit`: sets per unit
 * (a coder set takes the draft's coders per unit). `way`, for coders only:
 * as many new units each (`evenly`), or first to who has the fewest
 * uncoded units (`fewest`).
 */
export const DivideUnitsSchema = z.object({
  units: DivideWhichSchema,
  sets: z.array(SetNameSchema).min(1).max(MAX_CODERS_PER_REQUEST),
  orderBy: ColumnsSchema.default([]),
  stratifyBy: ColumnsSchema.default([]),
  perUnit: z.number().int().min(1).default(1),
  way: z.enum(["evenly", "fewest"]).default("evenly"),
});
export type DivideUnits = z.input<typeof DivideUnitsSchema>;

/** What a division did: how many units it gave a set (or a coder). */
export const DivideUnitsResultSchema = z.object({ units: z.number().int().nonnegative() });
export type DivideUnitsResult = z.infer<typeof DivideUnitsResultSchema>;

/** Per unit, its values in the columns asked for. */
export type UnitValues = ReadonlyMap<number, Readonly<Record<string, UnitDataValue>>>;

const valueText = (value: UnitDataValue | undefined): string =>
  value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);

/** Two values in order: numbers by size, the rest as text (numbers in it by size), no value last. */
export function compareValues(a: UnitDataValue | undefined, b: UnitDataValue | undefined): number {
  const [x, y] = [valueText(a), valueText(b)];
  if (x === "" || y === "") return (x === "" ? 1 : 0) - (y === "" ? 1 : 0);
  if (typeof a === "number" && typeof b === "number") return a - b;
  return x.localeCompare(y, undefined, { numeric: true });
}

/**
 * The units in the order they are divided in: by the `orderBy` columns
 * (the first decides first; equal units keep their order), or without
 * them shuffled (seeded).
 */
export function divideOrder(units: readonly number[], values: UnitValues, orderBy: readonly string[], seed: number) {
  if (orderBy.length === 0) return seededShuffle([...units], seed);
  const of = (unit: number, column: string) => values.get(unit)?.[column];
  return [...units].sort((a, b) => {
    for (const column of orderBy) {
      const order = compareValues(of(a, column), of(b, column));
      if (order !== 0) return order;
    }
    return 0;
  });
}

/** A unit's stratum: its values in the `stratifyBy` columns together ("" without them). */
export function stratumOf(values: UnitValues, stratifyBy: readonly string[]): (unit: number) => string {
  if (stratifyBy.length === 0) return () => "";
  return (unit) => JSON.stringify(stratifyBy.map((column) => valueText(values.get(unit)?.[column])));
}

/**
 * Divides units (in the order given) over sets named `names`, each unit
 * to `perUnit` of them: in turn, stratum by stratum, so every set gets
 * about as many units of each stratum, and about as many in all. Each
 * set's units stay in the order given.
 */
export function divideUnits(
  units: readonly number[],
  options: { names: readonly string[]; perUnit?: number; stratum?: (unit: number) => string },
): { name: string; unitIds: number[] }[] {
  const n = options.names.length;
  const perUnit = Math.min(n, Math.max(1, Math.floor(options.perUnit ?? 1)));
  const rank = new Map(units.map((u, i) => [u, i]));
  const strata = new Map<string, number[]>();
  for (const unit of units) {
    const key = options.stratum?.(unit) ?? "";
    if (!strata.has(key)) strata.set(key, []);
    strata.get(key)!.push(unit);
  }
  const sets = options.names.map((name) => ({ name, unitIds: [] as number[] }));
  let next = 0;
  for (const unit of [...strata.values()].flat())
    for (let j = 0; j < perUnit; j++) sets[next++ % n]!.unitIds.push(unit);
  for (const set of sets) set.unitIds.sort((a, b) => rank.get(a)! - rank.get(b)!);
  return sets;
}
