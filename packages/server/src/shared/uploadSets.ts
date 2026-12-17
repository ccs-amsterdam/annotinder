import {
  CODER_SET,
  PART_SET,
  ROLE_COLUMNS,
  TEST_SET,
  TEST_SET_TYPES,
  isRoleColumn,
  type SetCell,
} from "@annotinder/contracts";
import { sql } from "drizzle-orm";
import { row, type Db } from "../db/index.js";
import { changeTestUnits } from "./coderAssignment.js";
import { requireAssigning } from "./distribution.js";
import { HttpError } from "./http.js";
import { listSetGroups } from "./sets.js";
import { whoCodes } from "./studies.js";
import { checkCoderSet } from "./studyCoders.js";

// The set columns of a units upload (docs/architecture.md §6.4): each
// unit's cell (`UnitCreate.sets`) replaces its sets in that column of the
// draft; the column's other units keep theirs. Positions are stored as
// given, so a file uploaded in batches keeps its order.

/** An uploaded unit's cells, by set column. */
export interface UploadedCells {
  unitId: number;
  externalId: string;
  sets?: Record<string, SetCell>;
}

/** One unit's cell in one column. */
interface Cell {
  unitId: number;
  externalId: string;
  cell: SetCell;
}

/** Writes the upload's set cells into the draft's sets. Run it in the upload's transaction. */
export async function putUploadedSets(
  db: Db,
  studyId: number,
  units: readonly UploadedCells[],
  coderIdOf: (value: string) => string | undefined,
): Promise<void> {
  const columns = [...new Set(units.flatMap((u) => Object.keys(u.sets ?? {})))];
  if (columns.length === 0) return;
  await checkColumns(db, studyId, columns);
  for (const column of columns) {
    const cells = units.flatMap((u) => {
      const cell = u.sets?.[column];
      return cell ? [{ unitId: u.unitId, externalId: u.externalId, cell }] : [];
    });
    const write = () => putCells(db, studyId, column, cells, coderIdOf);
    await (column === TEST_SET ? changeTestUnits(db, studyId, write) : write());
  }
}

/** 400 for a column the study can't have as a set column (a team's role columns; a crowd's part and test sets and its group sets). */
async function checkColumns(db: Db, studyId: number, columns: string[]): Promise<void> {
  const crowd = (await whoCodes(db, studyId)).kind === "crowd";
  const groupSets = (await listSetGroups(db, studyId)).map((g) => g.name).filter((name) => !isRoleColumn(name));
  const allowed = crowd ? [PART_SET, TEST_SET, ...groupSets] : [...ROLE_COLUMNS];
  const odd = columns.find((c) => !allowed.includes(c));
  if (odd === undefined) return;
  const hint = crowd ? " A group set is added on the Coders page first." : "";
  throw new HttpError(
    400,
    `'${odd}' is not a set column of this study: it can have ${allowed.join(", ")}.${hint}`,
    "unknown_set_column",
  );
}

/** Replaces the units' sets in a column with their cells. */
async function putCells(
  db: Db,
  studyId: number,
  column: string,
  cells: Cell[],
  coderIdOf: (value: string) => string | undefined,
): Promise<void> {
  if (column === CODER_SET) {
    await requireAssigning(db, studyId);
    cells = cells.map((c) => ({ ...c, cell: byCoderId(c.cell, coderIdOf) }));
    await checkCoderSet(db, studyId, [...new Set(cells.flatMap((c) => Object.keys(c.cell)))]);
  }
  if (column === TEST_SET) checkTestCells(cells);
  await writeCells(db, studyId, column, cells);
  const mixed = await row<{ name: string }>(
    db,
    sql`SELECT s.name FROM unit_sets s JOIN unit_set_members m ON m.set_id = s.id
    WHERE s.study_id = ${studyId} AND NOT s.live AND s.grp = ${column}
    GROUP BY s.name HAVING count(m.position) > 0 AND count(m.position) < count(*) LIMIT 1`,
  );
  if (mixed)
    throw new HttpError(
      400,
      `${column}, set ${mixed.name}: some units have a position in it and others don't (all or none)`,
    );
}

/** A coder set's cell by coder id: names of one coder (`anna@uni.nl`, `Anna@uni.nl`, her id) are one set. */
function byCoderId(cell: SetCell, coderIdOf: (value: string) => string | undefined): SetCell {
  const merged: SetCell = {};
  for (const [name, position] of Object.entries(cell)) {
    const id = coderIdOf(name) ?? name;
    merged[id] = merged[id] ?? position;
  }
  return merged;
}

/** 400 unless each cell names one test set at most. */
function checkTestCells(cells: Cell[]): void {
  for (const { externalId, cell } of cells) {
    const names = Object.keys(cell);
    const odd = names.find((n) => !(TEST_SET_TYPES as readonly string[]).includes(n));
    if (odd !== undefined)
      throw new HttpError(400, `Unit '${externalId}': '${odd}' is not a test set (${TEST_SET_TYPES.join(", ")})`);
    if (names.length > 1) throw new HttpError(400, `Unit '${externalId}': a unit is in one test set at most`);
  }
}

/** The units leave the column's sets, then join their cells' sets (made when new), at the cells' positions. */
async function writeCells(db: Db, studyId: number, column: string, cells: Cell[]): Promise<void> {
  const draftSets = sql`SELECT id FROM unit_sets WHERE study_id = ${studyId} AND NOT live AND grp = ${column}`;
  await db.execute(sql`DELETE FROM unit_set_members
    WHERE set_id IN (${draftSets}) AND unit_id = ANY(${sql.param(cells.map((c) => c.unitId))}::bigint[])`);
  const members = cells.flatMap(({ unitId, cell }) =>
    Object.entries(cell).map(([name, position]) => ({ unitId, name, position })),
  );
  if (members.length === 0) return;
  const names = [...new Set(members.map((m) => m.name))];
  await db.execute(sql`INSERT INTO unit_sets (study_id, live, grp, name)
    SELECT ${studyId}, false, ${column}, name FROM unnest(${sql.param(names)}::text[]) AS name
    ON CONFLICT DO NOTHING`);
  await db.execute(sql`INSERT INTO unit_set_members (set_id, unit_id, position)
    SELECT s.id, m.unit_id, m.position
    FROM unnest(${sql.param(members.map((m) => m.name))}::text[], ${sql.param(members.map((m) => m.unitId))}::bigint[],
      ${sql.param(members.map((m) => m.position))}::int[]) AS m(name, unit_id, position)
    JOIN unit_sets s ON s.study_id = ${studyId} AND NOT s.live AND s.grp = ${column} AND s.name = m.name`);
}
