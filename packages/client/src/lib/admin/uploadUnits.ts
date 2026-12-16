import { errorText } from "../api/httpResearcherApi";
import {
  CODER_SET,
  addToSets,
  fieldNameProblem,
  formatSetCell,
  isRoleColumn,
  listedCoders,
  parseSetCell,
  roleColumnProblem,
  setsFromCells,
  type SetGroupResponse,
  type SetGroupWrite,
  type UnitCreate,
  type UnitField,
} from "@annotinder/contracts";
import { csvToUnits, type ColumnMapping, type CsvUnits } from "./csv";

/** A CSV file as read: its name, cells, and how it was read where that needs saying (`parseCsv`). */
export interface CsvFile {
  name: string;
  headers: string[];
  rows: string[][];
  hints: string[];
}

/**
 * What the headers say: the column with the units' ids (named id,
 * externalid or external_id; else none, -1), and the set columns: those
 * named like a role column or like one of the study's group sets
 * (`groupSets`), which are that column.
 */
export function detectColumns(
  headers: string[],
  groupSets: readonly string[] = [],
): { idColumn: number; roles: Record<number, string> } {
  const idColumn = headers.findIndex((h) => /^(id|externalid|external_id)$/i.test(h.trim()));
  const roles: Record<number, string> = {};
  headers.forEach((header, column) => {
    const name = header.trim();
    if (column !== idColumn && (isRoleColumn(name) || groupSets.includes(name))) roles[column] = name;
  });
  return { idColumn, roles };
}

/** The upload's error while no column is the units' ids. */
export const NO_ID_COLUMN = "Choose the column with each unit's id: set its type to Unit id";

/**
 * Random unit ids, unique among themselves and not in `taken`: 12 letters
 * and digits, for a CSV without ids.
 */
export function randomUnitIds(count: number, taken: Set<string> = new Set()): string[] {
  const ids = new Set<string>();
  while (ids.size < count) {
    const bytes = crypto.getRandomValues(new Uint8Array(12));
    const id = Array.from(bytes, (b) => ID_CHARS[b % ID_CHARS.length]).join("");
    if (!taken.has(id)) ids.add(id);
  }
  return [...ids];
}
const ID_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";

/**
 * The file with a column of random ids (`randomUnitIds`) before its other
 * columns, named `id` (`random_id` if the file has an `id`): column n
 * becomes n + 1.
 */
export function withRandomIds(csv: CsvFile): CsvFile {
  const ids = randomUnitIds(csv.rows.length);
  const header = csv.headers.includes("id") ? "random_id" : "id";
  return { ...csv, headers: [header, ...csv.headers], rows: csv.rows.map((row, i) => [ids[i], ...row]) };
}

/**
 * What a CSV makes with its columns uploaded so: the units, the set
 * columns (`roles`: per file column, the column with a role or the group
 * set it is), and the errors that block the upload. `idColumn` -1: none chosen.
 */
export function csvUpload(
  csv: CsvFile,
  idColumn: number,
  mapping: ColumnMapping[],
  roles: Record<number, string>,
  studyFields: UnitField[],
): CsvUpload {
  if (idColumn < 0)
    return {
      fields: [],
      units: [],
      errors: [NO_ID_COLUMN],
      setGroups: [],
    };
  const units = csvToUnits(csv.headers, csv.rows, idColumn, mapping, studyFields);
  const errors = [...units.errors];
  const setGroups = Object.entries(roles).map(([column, group]) => {
    const cells = csv.rows.map((r) => ({ externalId: (r[idColumn] ?? "").trim(), cell: r[Number(column)] ?? "" }));
    const problem = roleCellsProblem(group, cells);
    if (problem) errors.push(`Column ${csv.headers[Number(column)]}: ${problem}`);
    return { group, cells };
  });
  const groups = setGroups.map((g) => g.group);
  const twice = groups.find((g, i) => groups.indexOf(g) !== i);
  if (twice) errors.push(`Two columns are uploaded as ${twice}`);
  return { ...units, errors, setGroups };
}

/**
 * What is wrong with a set column: a group set's name that can't be a
 * field's, a cell that can't be read, or sets the role doesn't allow
 * (test_set: only overlap, practice or check, one per unit).
 */
function roleCellsProblem(group: string, cells: { cell: string }[]): string | null {
  const name = fieldNameProblem(group);
  if (name) return `the group set's name '${group}': ${name}`;
  const bad = cells.map((c) => parseSetCell(c.cell)).find((p) => "error" in p);
  if (bad && "error" in bad) return bad.error;
  const sets = setsFromCells(cells.map((c, i) => ({ unitId: i, cell: c.cell })));
  return "error" in sets ? sets.error : roleColumnProblem(group, sets);
}

/** The most units per `POST /units`. */
export const UPLOAD_BATCH = 200;

/** A set column in the file (one with a role, or a group set): which one, and per unit (by id) its cell. */
interface CsvSetGroup {
  group: string;
  cells: { externalId: string; cell: string }[];
}

/**
 * The values of a file's `coder_set` column that name no coder of the
 * study who signs in (`idOf`: such a coder's email address or id, admin/coderNames.ts),
 * each once, ignoring case (as addresses are matched): the upload doesn't
 * start until they are added. Cells that can't be read are left to their
 * own error.
 */
export function unknownFileCoders(
  setGroups: readonly CsvSetGroup[],
  idOf: (value: string) => string | undefined,
): string[] {
  const cells = setGroups.find((g) => g.group === CODER_SET)?.cells ?? [];
  const unknown = new Map<string, string>();
  for (const { cell } of cells) {
    const entries = parseSetCell(cell);
    if ("error" in entries) continue;
    for (const { set } of entries)
      if (idOf(set) === undefined && !unknown.has(set.toLowerCase())) unknown.set(set.toLowerCase(), set);
  }
  return [...unknown.values()];
}

/**
 * A `coder_set` cell with each coder as the study knows them: by id (a value
 * that names no coder stays as written). Values that name one coder
 * (`anna@uni.nl`, her id) are one entry, the first.
 */
function coderIdsCell(cell: string, idOf: (value: string) => string | undefined): string {
  const entries = parseSetCell(cell);
  if ("error" in entries) return cell;
  const seen = new Set<string>();
  return formatSetCell(
    entries.flatMap((entry) => {
      const set = idOf(entry.set) ?? entry.set;
      if (seen.has(set)) return [];
      seen.add(set);
      return [{ ...entry, set }];
    }),
  );
}

/** What to tell the researcher about coders a file names that the study doesn't have. */
export function unknownCodersText(unknown: readonly string[]): string {
  return `The coder_set column has ${unknown.length === 1 ? "an email address" : "email addresses"} without a coder in this study: ${listedCoders(unknown)}. Add ${unknown.length === 1 ? "this coder" : "these coders"} first, or take ${unknown.length === 1 ? "it" : "them"} out of the file.`;
}

/** What a CSV makes: the units, and its columns with a role. */
export type CsvUpload = CsvUnits & { setGroups: CsvSetGroup[] };

/** How new units join a role column the file doesn't have. */
export type JoinMode = "distribute" | "new";

export interface UnitsUpload {
  units: UnitCreate[];
  /** The types of new link columns (image, audio, video), which their values can't tell the server. */
  fields?: UnitField[];
  overwrite: boolean;
  overwriteCoded: boolean;
  /** The file's role columns: each replaces what the column had. */
  setGroups: CsvSetGroup[];
  /** Role columns of the study the new units join, and how. */
  join: { group: SetGroupResponse; mode: JoinMode }[];
  /** The ids (in the file) of the units the study didn't have. */
  addedIds: string[];
  /** For shuffling the new units over sets. */
  seed: number;
  /** The id of the coder a `coder_set` value names (by email address or id). */
  coderIdOf: (value: string) => string | undefined;
}

/** The server calls an upload makes. */
export interface UploadApi {
  createUnits(body: {
    units: UnitCreate[];
    overwrite: boolean;
    overwriteCoded: boolean;
    fields?: UnitField[];
  }): Promise<unknown>;
  listUnits(): Promise<{ id: number; externalId: string }[]>;
  putSetGroup(group: string, body: SetGroupWrite): Promise<unknown>;
}

interface UploadOutcome {
  /** How many of the units were uploaded. */
  uploaded: number;
  /** Why it stopped before the end; null: everything was uploaded. */
  error: string | null;
}

/**
 * Uploads the units in batches, then the role columns. Stops at the first
 * failure and says how far it got: the batches before it stay uploaded.
 */
export async function uploadUnits(
  upload: UnitsUpload,
  api: UploadApi,
  onProgress: (uploaded: number) => void,
): Promise<UploadOutcome> {
  let uploaded = 0;
  try {
    for (; uploaded < upload.units.length; uploaded += UPLOAD_BATCH) {
      onProgress(uploaded);
      await api.createUnits({
        overwrite: upload.overwrite,
        overwriteCoded: upload.overwrite && upload.overwriteCoded,
        units: upload.units.slice(uploaded, uploaded + UPLOAD_BATCH),
        ...(upload.fields?.length ? { fields: upload.fields } : {}),
      });
    }
    uploaded = upload.units.length;
    await uploadSets(upload, api);
    return { uploaded, error: null };
  } catch (e) {
    // The server's own words where it gave them
    return { uploaded, error: errorText(e) };
  }
}

/** The new units into the chosen role columns, and the file's role columns. */
async function uploadSets(upload: UnitsUpload, api: UploadApi): Promise<void> {
  const joins = upload.addedIds.length > 0 ? upload.join : [];
  if (upload.setGroups.length === 0 && joins.length === 0) return;
  const ids = new Map((await api.listUnits()).map((u) => [u.externalId, u.id]));
  const newIds = upload.addedIds.flatMap((externalId) => ids.get(externalId) ?? []);
  for (const { group, mode } of joins) {
    await api.putSetGroup(group.name, { sets: addToSets(group.sets, newIds, mode, upload.seed) });
  }
  for (const { group, cells } of upload.setGroups) {
    // A coder set names coders as people wrote them: the study knows them by id, before the sets are made
    const cellOf = (cell: string) => (group === CODER_SET ? coderIdsCell(cell, upload.coderIdOf) : cell);
    const sets = setsFromCells(
      cells.flatMap((c) => (ids.has(c.externalId) ? [{ unitId: ids.get(c.externalId)!, cell: cellOf(c.cell) }] : [])),
    );
    if ("error" in sets) throw new Error(sets.error);
    await api.putSetGroup(group, { sets });
  }
}

/** What to tell the researcher after an upload that stopped half way. */
export function uploadFailureText(outcome: UploadOutcome, total: number): string {
  if (outcome.uploaded === total)
    return `The ${total} units were uploaded, but their sets were not saved: ${outcome.error}`;
  return `Uploaded ${outcome.uploaded} of ${total} units, then it stopped: ${outcome.error}`;
}

/**
 * Uploading a role column replaces it: units that are in the column now and
 * not in the file lose their value. Per role column in the file, how many.
 */
export function unitsLosingRole(
  setGroups: CsvSetGroup[],
  studyGroups: SetGroupResponse[],
  studyUnits: { id: number; externalId: string }[],
): { group: string; count: number }[] {
  const externalIds = new Map(studyUnits.map((u) => [u.id, u.externalId]));
  return setGroups.flatMap(({ group, cells }) => {
    const inFile = new Set(cells.map((c) => c.externalId));
    const inColumn = new Set(studyGroups.find((g) => g.name === group)?.sets.flatMap((s) => s.unitIds) ?? []);
    const count = [...inColumn].filter((id) => !inFile.has(externalIds.get(id) ?? "")).length;
    return count > 0 ? [{ group, count }] : [];
  });
}
