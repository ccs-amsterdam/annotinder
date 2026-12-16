import {
  CODER_SET,
  DivideUnitsSchema,
  TEST_SET,
  divideOrder,
  divideUnits,
  isRoleColumn,
  stratumOf,
  type DivideWhich,
  type SetGroupResponse,
  type UnitSet,
  type UnitValues,
} from "@annotinder/contracts";
import type { z } from "zod";
import type { Db } from "../db/index.js";
import { lockUnits } from "../db/locks.js";
import { distributeOverCoders } from "./coderAssignment.js";
import { HttpError } from "./http.js";
import { listSetGroups, putSetGroup } from "./sets.js";
import { filteredUnitIds } from "./unitFilter.js";
import { draftColumnValues, getUnitFields, unitIds } from "./units.js";

// The Units page's one dialog (contracts divideUnits.ts): units divided
// over a column's sets, the coders of the coder set, a crowd's groups or
// the parts. The units divided leave the column's other sets; the rest of
// the column stays.

type Divide = z.output<typeof DivideUnitsSchema>;

/** The draft's units a division takes, in id order: 400 for ids that aren't the draft's. */
async function whichUnits(db: Db, studyId: number, which: DivideWhich): Promise<number[]> {
  const all = await unitIds(db, studyId, false);
  if (which.from === "all") return all;
  if (which.from === "filter") return filteredUnitIds(db, studyId, which.filter);
  const own = new Set(all);
  const foreign = which.ids.filter((id) => !own.has(id));
  if (foreign.length > 0) throw new HttpError(400, `Not units of this study: ${foreign.slice(0, 10).join(", ")}`);
  return [...new Set(which.ids)].sort((a, b) => a - b);
}

/** 400 for columns the units don't have. */
async function checkColumns(db: Db, studyId: number, columns: readonly string[]): Promise<void> {
  const fields = new Set((await getUnitFields(db, studyId)).map((f) => f.name));
  const missing = columns.filter((c) => !fields.has(c));
  if (missing.length > 0)
    throw new HttpError(400, `The units have no field ${missing.map((c) => `'${c}'`).join(", ")}`);
}

const testUnits = (groups: readonly SetGroupResponse[]) =>
  new Set(groups.find((g) => g.name === TEST_SET)?.sets.flatMap((s) => s.unitIds) ?? []);

/** Sorts unit ids by the order columns (the units' values in them). */
const sortedBy = (values: UnitValues, orderBy: readonly string[]) => (ids: number[]) =>
  divideOrder(ids, values, orderBy, 0);

/**
 * The column with the units divided over the named sets: they leave its
 * other sets; a set they leave empty goes (unless it is named). A named set
 * that exists keeps its units, the new ones after them.
 */
function columnWith(existing: readonly UnitSet[], divided: { name: string; unitIds: number[] }[], ordered: boolean) {
  const moved = new Set(divided.flatMap((s) => s.unitIds));
  const named = new Map(divided.map((s) => [s.name, s.unitIds]));
  const kept = existing.flatMap((s) => {
    const left = s.unitIds.filter((id) => !moved.has(id));
    const added = named.get(s.name);
    if (added) return [{ ...s, unitIds: [...left, ...added], ordered: s.ordered || ordered }];
    return left.length > 0 || s.unitIds.length === 0 ? [{ ...s, unitIds: left }] : [];
  });
  const added = divided.filter((s) => !existing.some((e) => e.name === s.name)).map((s) => ({ ...s, ordered }));
  return [...kept, ...added];
}

/**
 * Divides the draft's units over a column's sets (`body`, contracts
 * `DivideUnitsSchema`); returns how many units (for coders: units given to
 * a coder) it divided. A group set leaves out the test units (they are for
 * every group). Run it in a transaction.
 */
export async function divideUnitsInto(db: Db, studyId: number, group: string, body: Divide): Promise<number> {
  if (group === TEST_SET) throw new HttpError(400, "Test units are chosen with the test set's own dialog");
  await lockUnits(db, studyId, "write");
  const { orderBy, stratifyBy } = body;
  await checkColumns(db, studyId, [...orderBy, ...stratifyBy]);
  const chosen = await whichUnits(db, studyId, body.units);
  const values = await draftColumnValues(db, studyId, [...new Set([...orderBy, ...stratifyBy])]);
  const order = divideOrder(chosen, values, orderBy, Math.floor(Math.random() * 1_000_000));
  const stratum = stratifyBy.length > 0 ? stratumOf(values, stratifyBy) : undefined;
  if (group === CODER_SET)
    return distributeOverCoders(db, studyId, order, body.sets, {
      way: body.way,
      stratum,
      sorted: orderBy.length > 0 ? sortedBy(values, orderBy) : undefined,
    });
  const groups = await listSetGroups(db, studyId);
  const tests = isRoleColumn(group) ? new Set<number>() : testUnits(groups);
  const units = order.filter((id) => !tests.has(id));
  const divided = divideUnits(units, { names: body.sets, perUnit: body.perUnit, stratum });
  const existing = groups.find((g) => g.name === group)?.sets ?? [];
  await putSetGroup(db, studyId, group, columnWith(existing, divided, orderBy.length > 0));
  return units.length;
}
