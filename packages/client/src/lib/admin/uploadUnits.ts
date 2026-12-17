import { errorText } from "../api/httpResearcherApi";
import {
  addToSets,
  isRoleColumn,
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

/** The column with the units' ids, by its name (id, externalid or external_id); -1: none. */
export const idColumnOf = (headers: string[]): number =>
  headers.findIndex((h) => /^(id|externalid|external_id)$/i.test(h.trim()));

/**
 * The uploaded fields that look like sets: named like a set column with a
 * role or like one of the study's set columns (`groups`). After the upload
 * the researcher can make the sets from them.
 */
export function setLikeFields(fields: readonly string[], groups: readonly string[]): string[] {
  return fields.filter((f) => isRoleColumn(f) || groups.includes(f));
}

/** The upload's error while no column is the units' ids. */
const NO_ID_COLUMN = "Choose the column with each unit's id";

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
 * What a CSV makes with its columns uploaded so: the units, and the errors
 * that block the upload. `idColumn` -1: none chosen; `setColumns`: the set
 * columns the study can have.
 */
export function csvUpload(
  csv: CsvFile,
  idColumn: number,
  mapping: ColumnMapping[],
  studyFields: UnitField[],
  setColumns: readonly string[] = [],
): CsvUnits {
  if (idColumn < 0) return { fields: [], uploaded: [], setColumns: [], units: [], errors: [NO_ID_COLUMN] };
  return csvToUnits(csv.headers, csv.rows, idColumn, mapping, studyFields, setColumns);
}

/** The most units per `POST /units`. */
export const UPLOAD_BATCH = 200;

/** How new units join a set column. */
export type JoinMode = "distribute" | "new";

export interface UnitsUpload {
  units: UnitCreate[];
  /** The types of new link columns (image, audio, video), which their values can't tell the server. */
  fields?: UnitField[];
  overwrite: boolean;
  overwriteCoded: boolean;
  /** Set columns of the study the new units join, and how. */
  join: { group: SetGroupResponse; mode: JoinMode }[];
  /** The ids (in the file) of the units the study didn't have. */
  addedIds: string[];
  /** For shuffling the new units over sets. */
  seed: number;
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
 * Uploads the units in batches, then adds the new ones to sets. Stops at the first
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

/** The new units into the chosen set columns. */
async function uploadSets(upload: UnitsUpload, api: UploadApi): Promise<void> {
  if (upload.addedIds.length === 0 || upload.join.length === 0) return;
  const ids = new Map((await api.listUnits()).map((u) => [u.externalId, u.id]));
  const newIds = upload.addedIds.flatMap((externalId) => ids.get(externalId) ?? []);
  for (const { group, mode } of upload.join) {
    await api.putSetGroup(group.name, { sets: addToSets(group.sets, newIds, mode, upload.seed) });
  }
}

/** What to tell the researcher after an upload that stopped half way. */
export function uploadFailureText(outcome: UploadOutcome, total: number): string {
  if (outcome.uploaded === total)
    return `The ${total} units were uploaded, but their sets were not saved: ${outcome.error}`;
  return `Uploaded ${outcome.uploaded} of ${total} units, then it stopped: ${outcome.error}`;
}
