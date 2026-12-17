import { useMemo, useState } from "react";
import type { UnitField } from "@annotinder/contracts";
import {
  assignAllColumns,
  initialMapping,
  mappingProblems,
  parseCsv,
  type ColumnMapping,
  type CsvUnits,
} from "../../../../admin/csv";
import { csvUpload, idColumnOf, withRandomIds, type CsvFile } from "../../../../admin/uploadUnits";

/** How the chosen file's columns are uploaded, and what that makes. */
export interface CsvMapping {
  /** The chosen file; null: none yet. */
  csv: CsvFile | null;
  /** Why the chosen file can't be used. */
  fileError: string | null;
  /** The column with the units' ids; -1: none chosen. */
  idColumn: number;
  mapping: ColumnMapping[];
  /** What is wrong with each column's mapping (null: nothing). */
  problems: (string | null)[];
  /** The units the file makes (with `errors` that block them); null without a file. */
  result: CsvUnits | null;
  openFile: (file: File) => Promise<void>;
  closeFile: () => void;
  /** Every column not uploaded yet gets its own (valid) name. */
  useColumnNames: () => void;
  /** No column is uploaded as a field. */
  clearFields: () => void;
  setColumn: (column: number, next: Partial<ColumnMapping>) => void;
  /** The column with the units' ids. */
  setId: (column: number) => void;
  /** Adds an `id` column of random ids to the file, as the units' ids. */
  createIds: () => void;
}

/**
 * The state of a CSV upload's form: the file, which column is the units'
 * id, and as which field (or set column, of `setColumns`) and type the
 * other columns are uploaded. The id column is not also a field.
 */
export function useCsvMapping(studyFields: UnitField[], setColumns: readonly string[]): CsvMapping {
  const [csv, setCsv] = useState<CsvFile | null>(null);
  const [idColumn, setIdColumn] = useState(0);
  const [mapping, setMapping] = useState<ColumnMapping[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const result = useMemo(
    () => (csv ? csvUpload(csv, idColumn, mapping, studyFields, setColumns) : null),
    [csv, idColumn, mapping, studyFields, setColumns],
  );

  const setColumn = (column: number, next: Partial<ColumnMapping>) =>
    setMapping((current) => current.map((m) => (m.column === column ? { ...m, ...next } : m)));

  async function openFile(file: File) {
    setFileError(null);
    const parsed = parseCsv(await file.text());
    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      setFileError(`${file.name} has no rows: a CSV needs a header row and at least one row of units.`);
      return;
    }
    const id = idColumnOf(parsed.headers);
    setCsv({ name: file.name, headers: parsed.headers, rows: parsed.rows, hints: parsed.hints });
    setIdColumn(id);
    setMapping(
      initialMapping(parsed.headers, parsed.rows, studyFields).map((m) => (m.column === id ? { ...m, field: "" } : m)),
    );
  }

  return {
    csv,
    fileError,
    idColumn,
    mapping,
    problems: csv ? mappingProblems(csv.rows, mapping, studyFields, setColumns) : [],
    result,
    openFile,
    closeFile: () => setCsv(null),
    useColumnNames: () => {
      if (csv) setMapping(assignAllColumns(csv.headers, csv.rows, mapping, studyFields, idColumn));
    },
    clearFields: () => setMapping(mapping.map((m) => ({ ...m, field: "" }))),
    setColumn,
    setId: (column) => {
      setIdColumn(column);
      setColumn(column, { field: "" });
    },
    createIds: () => {
      if (!csv) return;
      setCsv(withRandomIds(csv));
      setIdColumn(0);
      setMapping([{ column: 0, field: "", type: "text" }, ...mapping.map((m) => ({ ...m, column: m.column + 1 }))]);
    },
  };
}
