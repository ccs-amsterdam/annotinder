import type { UnitCondition, UnitFilter } from "@annotinder/contracts";
import { and, asc, eq, sql, type SQL } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { unitDraft, unitFieldNames, unitValues, units } from "../db/schema/index.js";

// The Units page's filter (contracts unitFilter.ts), in the database: each
// condition on a draft unit's value in one column.

/** Whether the draft unit (`units` of the outer query) has a value in `field` that passes `test`. */
function hasValue(field: string, test: (value: SQL) => SQL): SQL {
  return sql`EXISTS (
    SELECT 1 FROM ${unitDraft} d
    JOIN ${unitFieldNames} f ON f.id = d.field_id
    JOIN ${unitValues} v ON v.id = d.value_id
    WHERE d.unit_id = ${units.id} AND f.name = ${field} AND ${test(sql`v.value`)})`;
}

/** A value as text: a text as it is, a number or true/false as written, a list as JSON. */
const asText = (value: SQL) => sql`(${value} #>> '{}')`;

/** A number value as a number (NULL for any other value). */
const asNumber = (value: SQL) =>
  sql`(CASE WHEN jsonb_typeof(${value}) = 'number' THEN (${value} #>> '{}')::numeric END)`;

function conditionSql(c: UnitCondition): SQL {
  if (c.op === "equals")
    return c.value === ""
      ? sql`NOT ${hasValue(c.field, (v) => sql`${asText(v)} <> ''`)}`
      : hasValue(c.field, (v) => sql`${asText(v)} = ${c.value}`);
  if (c.op === "contains") return hasValue(c.field, (v) => sql`strpos(lower(${asText(v)}), lower(${c.value})) > 0`);
  return hasValue(c.field, (v) =>
    and(
      sql`${asNumber(v)} IS NOT NULL`,
      c.min !== undefined ? sql`${asNumber(v)} >= ${String(c.min)}::numeric` : undefined,
      c.max !== undefined ? sql`${asNumber(v)} <= ${String(c.max)}::numeric` : undefined,
    )!,
  );
}

/** The draft's units (or the `removed` ones) that meet every condition, in id order. */
export async function filteredUnitIds(db: Db, studyId: number, filter: UnitFilter, removed = false): Promise<number[]> {
  const rows = await db
    .select({ id: units.id })
    .from(units)
    .where(and(eq(units.studyId, studyId), eq(units.inDraft, !removed), ...filter.map(conditionSql)))
    .orderBy(asc(units.id));
  return rows.map((r) => r.id);
}
