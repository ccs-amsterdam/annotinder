import {
  UNIT_FIELD_TYPES,
  inferFieldType,
  fieldNameProblem,
  parseSetCell,
  isMediaKind,
  parseFieldValue,
  toUnitFieldName,
  type UnitCreate,
  type UnitData,
  type UnitField,
  type UnitFieldType,
} from "@annotinder/contracts";

/**
 * The CSV parser of the units upload (docs/client.md §7): quoted cells (with
 * separators, newlines and `""` in them), commas or semicolons, a byte order
 * mark. The first line is the header; empty lines are left out.
 */
export function parseCsv(text: string): ParsedCsv {
  const content = text.startsWith("﻿") ? text.slice(1) : text;
  const separator = separatorOf(content);
  const { lines, unclosedQuoteLine } = splitCells(content, separator);
  const [headers = [], ...rows] = lines.filter((r) => !(r.length === 1 && r[0] === ""));

  const hints: string[] = [];
  if (separator === ";") hints.push("Read as separated by semicolons (;): the first line has no commas.");
  if (unclosedQuoteLine !== null)
    hints.push(
      `The quote (") that opens a cell on line ${unclosedQuoteLine} is never closed: everything after it was read as one cell. A quote inside a quoted cell is written twice ("").`,
    );
  const ragged = rows.filter((r) => r.length !== headers.length).length;
  if (ragged > 0)
    hints.push(
      `${ragged} row${ragged === 1 ? " has" : "s have"} more or fewer cells than the first line (${headers.length}): missing cells are empty, extra cells are left out.`,
    );
  return { headers, rows, separator, hints };
}

interface ParsedCsv {
  headers: string[];
  rows: string[][];
  separator: Separator;
  /** What the researcher should know about how the file was read: a semicolon file, a stray quote, ragged rows. */
  hints: string[];
}

type Separator = "," | ";";

/** Semicolons (what a spreadsheet writes in many countries) when the first line has them and no comma. */
function separatorOf(content: string): Separator {
  const end = content.indexOf("\n");
  const firstLine = end < 0 ? content : content.slice(0, end);
  return firstLine.includes(";") && !firstLine.includes(",") ? ";" : ",";
}

/**
 * The cells per line. A quote opens a quoted cell only at the cell's start
 * (elsewhere it is a character, as in `5" screen`); in a quoted cell `""` is a quote.
 */
function splitCells(content: string, separator: Separator): { lines: string[][]; unclosedQuoteLine: number | null } {
  const lines: string[][] = [];
  let line: string[] = [];
  let cell = "";
  let lineNumber = 1;
  // The line a quoted cell opened on, while inside it
  let quoteOpenedOn: number | null = null;
  // A cell that was quoted and closed: what follows (until the separator) is kept as it is
  let closed = false;

  const endCell = () => {
    line.push(cell);
    cell = "";
    closed = false;
  };
  const endLine = () => {
    endCell();
    lines.push(line);
    line = [];
  };

  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    if (char === "\n") lineNumber++;
    if (quoteOpenedOn !== null) {
      if (char !== '"') cell += char;
      else if (content[i + 1] === '"') {
        cell += '"';
        i++;
      } else {
        quoteOpenedOn = null;
        closed = true;
      }
    } else if (char === '"' && cell === "" && !closed) quoteOpenedOn = lineNumber;
    else if (char === separator) endCell();
    else if (char === "\n") endLine();
    else if (char !== "\r") cell += char;
  }
  if (cell.length > 0 || line.length > 0) endLine();
  return { lines, unclosedQuoteLine: quoteOpenedOn };
}

/** A column's type in an upload: a field's, or `set` for a set column (JSON objects, contracts `parseSetCell`). */
export type ColumnType = UnitFieldType | "set";

/** The choices of a column's type. */
export const COLUMN_TYPES: readonly ColumnType[] = [...UNIT_FIELD_TYPES, "set"];

/**
 * How a CSV column is uploaded: as the field `field` (empty: not uploaded)
 * of type `type`, or with type `set` as the set column `field`. A field
 * the study already has keeps its type.
 */
export interface ColumnMapping {
  /** The column's index in the CSV. */
  column: number;
  field: string;
  type: ColumnType;
}

const isSetMapping = (m: ColumnMapping) => m.type === "set";

/** A column's type from its values: a set column when every value is a JSON object, else `inferFieldType`. */
function inferColumnType(values: string[]): ColumnType {
  const filled = values.map((v) => v.trim()).filter((v) => v !== "");
  return filled.length > 0 && filled.every((v) => v.startsWith("{")) ? "set" : inferFieldType(filled);
}

/** The type of each column, from its values. */
export function columnTypes(headers: string[], rows: string[][]): ColumnType[] {
  return headers.map((_, i) => inferColumnType(rows.map((r) => r[i] ?? "")));
}

/**
 * The starting mapping: a set column is uploaded as the set column of its
 * name; a column whose name (or its valid form, `toUnitFieldName`) is a
 * field of the study is linked to it; the others are not uploaded until
 * given a name.
 */
export function initialMapping(headers: string[], rows: string[][], studyFields: UnitField[]): ColumnMapping[] {
  const types = columnTypes(headers, rows);
  return headers.map((header, column) => {
    if (types[column] === "set") return { column, field: header.trim(), type: "set" };
    const field = studyFields.find((f) => f.name === header || f.name === toUnitFieldName(header));
    return field ? { column, field: field.name, type: field.type } : { column, field: "", type: types[column] };
  });
}

/**
 * Every column not uploaded yet (except the id column) gets its own name,
 * made valid and unique, and its inferred (or the existing field's) type.
 */
export function assignAllColumns(
  headers: string[],
  rows: string[][],
  mapping: ColumnMapping[],
  studyFields: UnitField[],
  idColumn = -1,
): ColumnMapping[] {
  const types = columnTypes(headers, rows);
  const taken = new Set(
    mapping
      .filter((m) => !isSetMapping(m))
      .map((m) => m.field)
      .filter(Boolean),
  );
  return mapping.map((m) => {
    if (m.field || m.column === idColumn) return m;
    if (isSetMapping(m)) return { ...m, field: headers[m.column].trim() };
    const existing = studyFields.find((f) => f.name === toUnitFieldName(headers[m.column]) && !taken.has(f.name));
    const field = existing
      ? existing.name
      : toUnitFieldName(headers[m.column], new Set([...taken, ...studyFields.map((f) => f.name)]));
    taken.add(field);
    return { ...m, field, type: existing ? existing.type : types[m.column] };
  });
}

/** The values of a column that don't fit a type: how many, and a few examples. */
function badValues(rows: string[][], column: number, type: ColumnType): { count: number; examples: string[] } {
  const fits = (v: string) => (type === "set" ? parseSetCell(v) : parseFieldValue(v, type)) !== undefined;
  const bad = rows.map((r) => r[column] ?? "").filter((v) => !fits(v));
  return { count: bad.length, examples: [...new Set(bad)].slice(0, 3) };
}

/**
 * What is wrong with each column's mapping (null: nothing): its name (a
 * set column must be one of `setColumns`), a duplicate, or values that
 * don't fit the type.
 */
export function mappingProblems(
  rows: string[][],
  mapping: ColumnMapping[],
  studyFields: UnitField[],
  setColumns: readonly string[] = [],
): (string | null)[] {
  return mapping.map((m) => {
    if (!m.field) return null;
    const existing = isSetMapping(m) ? undefined : studyFields.find((f) => f.name === m.field);
    const nameError = isSetMapping(m)
      ? setColumnProblem(m.field, setColumns)
      : existing
        ? null
        : fieldNameError(m.field);
    return nameError ?? duplicateProblem(m, mapping) ?? valuesProblem(rows, m.column, existing?.type ?? m.type);
  });
}

function fieldNameError(name: string): string | null {
  const problem = fieldNameProblem(name);
  return problem && `Field name: ${problem}`;
}

/** Two columns uploaded as one field, or as one set column. */
const duplicateProblem = (m: ColumnMapping, mapping: ColumnMapping[]) =>
  mapping.some((other) => other !== m && other.field === m.field && isSetMapping(other) === isSetMapping(m))
    ? `Two columns are uploaded as ${m.field}`
    : null;

/** Why a set column can't be uploaded by this name, or null. */
const setColumnProblem = (name: string, setColumns: readonly string[]) =>
  setColumns.includes(name) ? null : `Not a set column of this study (${setColumns.join(", ")})`;

/** How many values (with examples) don't fit the type, or null. */
function valuesProblem(rows: string[][], column: number, type: ColumnType): string | null {
  const { count, examples } = badValues(rows, column, type);
  if (count === 0) return null;
  const shown = examples.map((e) => `'${e}'`).join(", ");
  const one = count === 1;
  if (type === "set")
    return `${count} value${one ? " isn't a set cell" : "s aren't set cells"} ({"name": position or null}) (${shown})`;
  if (isMediaKind(type))
    return `${count} value${one ? " isn't an https:// link" : "s aren't https:// links"} (${shown})`;
  return `${count} value${one ? " isn't a" : "s aren't"} ${type === "text" ? "text" : `${type}${one ? "" : "s"}`} (${shown})`;
}

export interface CsvUnits {
  /** The fields the units will have: the study's, plus the new ones. */
  fields: UnitField[];
  /** The fields the file's columns are uploaded as. */
  uploaded: string[];
  /** The set columns the file's columns are uploaded as (`UnitCreate.sets`). */
  setColumns: string[];
  units: UnitCreate[];
  /** Problems that block the upload. */
  errors: string[];
}

/**
 * Converts parsed CSV rows to typed units (contracts unitFields.ts) by the
 * mapping: each uploaded column becomes a field, parsed as its type (a
 * study's field keeps its type), or a set column (`UnitCreate.sets`).
 * Fields of the study that no column is uploaded as are empty (null).
 * Empty number/boolean cells become null.
 */
export function csvToUnits(
  headers: string[],
  rows: string[][],
  idColumn: number,
  mapping: ColumnMapping[],
  studyFields: UnitField[] = [],
  setColumns: readonly string[] = [],
): CsvUnits {
  const chosen = mapping.filter((m) => m.field);
  const uploaded = chosen.filter((m) => !isSetMapping(m));
  const sets = chosen.filter(isSetMapping);
  const errors = mappingProblems(rows, mapping, studyFields, setColumns)
    .map((problem, i) => problem && `${headers[mapping[i].column]}: ${problem}`)
    .filter((e): e is string => e !== null);
  if (chosen.length === 0) errors.push("Choose at least one column to upload");
  const typeOf = (m: ColumnMapping) => studyFields.find((f) => f.name === m.field)?.type ?? (m.type as UnitFieldType);
  const added = uploaded
    .filter((m) => !studyFields.some((f) => f.name === m.field))
    .map((m) => ({ name: m.field, type: typeOf(m) }));
  const fields = [...studyFields, ...added];

  const units = rows.map((row): UnitCreate => {
    const data: UnitData = Object.fromEntries(studyFields.map((f) => [f.name, null]));
    for (const m of uploaded) data[m.field] = parseFieldValue(row[m.column] ?? "", typeOf(m)) ?? null;
    const unit = { externalId: (row[idColumn] ?? "").trim(), data };
    if (sets.length === 0) return unit;
    return { ...unit, sets: Object.fromEntries(sets.map((m) => [m.field, parseSetCell(row[m.column] ?? "") ?? {}])) };
  });
  if (units.some((u) => u.externalId === "")) errors.push(`Some rows have no ${headers[idColumn]}`);
  const ids = new Set<string>();
  const duplicate = units.find((u) => (ids.has(u.externalId) ? true : (ids.add(u.externalId), false)));
  if (duplicate) errors.push(`The id '${duplicate.externalId}' occurs more than once in ${headers[idColumn]}`);
  return { fields, uploaded: uploaded.map((m) => m.field), setColumns: sets.map((m) => m.field), units, errors };
}
