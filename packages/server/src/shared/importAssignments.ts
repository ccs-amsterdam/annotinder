import { CODER_SET, listedCoders, type AssignmentRow, type UnitSet } from "@annotinder/contracts";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { lockUnits } from "../db/locks.js";
import { units } from "../db/schema/index.js";
import { draftDistribution } from "./distribution.js";
import { HttpError } from "./http.js";
import { putSetGroup } from "./sets.js";
import { signInCoders } from "./studyCoders.js";

// "Import assignments" (docs/architecture.md §6.4): a team's coder set
// from a file of unit ids and coders' email addresses, with an optional
// order per row. It replaces the draft's coder set; deploying applies it.

/** Per coder id, their rows' units with their order. */
type Assigned = Map<string, { unitId: number; order?: number }[]>;

/** The draft's units by the researcher's id. */
async function unitIdsByExternalId(db: Db, studyId: number): Promise<Map<string, number>> {
  const rows = await db
    .select({ id: units.id, externalId: units.externalId })
    .from(units)
    .where(and(eq(units.studyId, studyId), eq(units.inDraft, true)));
  return new Map(rows.map((r) => [r.externalId, r.id]));
}

/** The study's coders who sign in, by email address (lower case). */
async function codersByEmail(db: Db, studyId: number): Promise<Map<string, string>> {
  const coders = await signInCoders(db, studyId);
  return new Map(coders.flatMap((c) => (c.email ? [[c.email.toLowerCase(), c.coder] as const] : [])));
}

/** The rows per coder: 400 for unit ids the draft doesn't have, and (`unknown_coders`) for addresses of no coder. */
async function assignedOf(db: Db, studyId: number, rows: readonly AssignmentRow[]): Promise<Assigned> {
  const unitIds = await unitIdsByExternalId(db, studyId);
  const coderIds = await codersByEmail(db, studyId);
  const missingUnits = [...new Set(rows.map((r) => r.id).filter((id) => !unitIds.has(id)))];
  if (missingUnits.length > 0) throw new HttpError(400, `Not units of this study: ${listedCoders(missingUnits)}`);
  const unknown = [...new Set(rows.map((r) => r.email.trim()).filter((e) => !coderIds.has(e.toLowerCase())))];
  if (unknown.length > 0)
    throw new HttpError(
      400,
      `No coder of this study signs in with ${unknown.length === 1 ? "this address" : "these addresses"}: ${listedCoders(unknown)}. Add them first (Coders, Add coders).`,
      "unknown_coders",
      undefined,
      { coders: unknown },
    );
  const assigned: Assigned = new Map();
  for (const row of rows) {
    const coder = coderIds.get(row.email.trim().toLowerCase())!;
    if (!assigned.has(coder)) assigned.set(coder, []);
    assigned.get(coder)!.push({ unitId: unitIds.get(row.id)!, order: row.order });
  }
  return assigned;
}

/** A coder's set: ordered when their rows have an order (400 when only some do). */
function coderSet(coder: string, rows: { unitId: number; order?: number }[]): UnitSet {
  const ordered = rows.filter((r) => r.order !== undefined).length;
  if (ordered > 0 && ordered < rows.length)
    throw new HttpError(400, `Some of a coder's rows have an order and others don't (all or none): ${coder}`);
  const sorted = ordered > 0 ? [...rows].sort((a, b) => a.order! - b.order!) : rows;
  return { name: coder, unitIds: [...new Set(sorted.map((r) => r.unitId))], ordered: ordered > 0 };
}

/** Replaces the draft's coder set with the rows' assignments. Run it in a transaction. */
export async function importAssignments(db: Db, studyId: number, rows: readonly AssignmentRow[]): Promise<void> {
  if ((await draftDistribution(db, studyId)).mode !== "own")
    throw new HttpError(409, "Units are divided automatically: choose “I assign them” first", "not_assigning");
  await lockUnits(db, studyId, "write");
  const assigned = await assignedOf(db, studyId, rows);
  await putSetGroup(
    db,
    studyId,
    CODER_SET,
    [...assigned].map(([coder, unitRows]) => coderSet(coder, unitRows)),
  );
}
