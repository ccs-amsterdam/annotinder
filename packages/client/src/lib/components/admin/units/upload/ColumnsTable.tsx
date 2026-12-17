import type { UnitField } from "@annotinder/contracts";
import { AlertCircle, Check } from "lucide-react";
import { COLUMN_TYPES, type ColumnMapping, type ColumnType } from "../../../../admin/csv";
import { Input } from "@/components/ui/input";
import type { CsvMapping } from "./useCsvMapping";
import { selectClass } from "@/components/ui/select-class";
import { fieldTypeLabel } from "../fieldTypes";

/** The dropdown's value for random ids. */
const RANDOM_IDS = "random";

/** Which column holds each unit's id, or random ids made for the file. */
export function IdColumnChoice({ csv }: { csv: CsvMapping }) {
  const file = csv.csv;
  if (!file) return null;
  return (
    <label className="flex flex-wrap items-center gap-2 text-sm">
      Each unit&apos;s id
      <select
        aria-label="Id column"
        className={`${selectClass} font-medium`}
        value={csv.idColumn}
        onChange={(e) => (e.target.value === RANDOM_IDS ? csv.createIds() : csv.setId(Number(e.target.value)))}
      >
        <option value={-1} disabled>
          Choose a column…
        </option>
        {file.headers.map((header, column) => (
          <option key={column} value={column}>
            {header}
          </option>
        ))}
        <option value={RANDOM_IDS}>Make random ids</option>
      </select>
    </label>
  );
}

/** The file's columns: per column a few values, as which field (or set column) it is uploaded, and its type. */
export function ColumnsTable({ csv, studyFields }: { csv: CsvMapping; studyFields: UnitField[] }) {
  const file = csv.csv;
  if (!file) return null;
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b bg-muted/50 text-left text-muted-foreground">
            <th className="p-1.5 font-medium">Column</th>
            <th className="p-1.5 font-medium">Values</th>
            <th className="p-1.5 font-medium">Upload as</th>
            <th className="p-1.5 font-medium">Type</th>
            <th className="p-1.5 font-medium" />
          </tr>
        </thead>
        <tbody>
          {csv.mapping.map((m, i) => (
            <ColumnRow
              key={m.column}
              header={file.headers[m.column]}
              samples={file.rows.slice(0, 3).map((r) => r[m.column] ?? "")}
              mapping={m}
              existing={m.type === "set" ? undefined : studyFields.find((f) => f.name === m.field)}
              isId={m.column === csv.idColumn}
              problem={csv.problems[i]}
              onChange={(next) => csv.setColumn(m.column, next)}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface ColumnRowProps {
  header: string;
  samples: string[];
  mapping: ColumnMapping;
  /** The study's field this column is uploaded as, if it exists. */
  existing: UnitField | undefined;
  isId: boolean;
  problem: string | null;
  onChange: (next: Partial<ColumnMapping>) => void;
}

function ColumnRow(props: ColumnRowProps) {
  const { header, samples, mapping, isId } = props;
  const uploaded = mapping.field !== "";
  const tone = isId ? "bg-primary/5" : uploaded ? "" : "text-muted-foreground";
  return (
    <tr className={`border-b align-top last:border-0 ${tone}`}>
      <td className="p-1.5 font-medium">{header}</td>
      <td className="max-w-56 p-1.5">
        <span className="line-clamp-2 break-all">{samples.filter(Boolean).join(" · ") || "(empty)"}</span>
      </td>
      <td className="p-1.5">
        <UploadAs {...props} />
      </td>
      <td className="p-1.5">{!isId && <ColumnType {...props} />}</td>
      <td className="p-1.5">{(isId || uploaded) && <ColumnCheck {...props} />}</td>
    </tr>
  );
}

/** What the column is uploaded as: the units' id, a field by its name (one of the study's, or a new one), or a set column. */
function UploadAs({ header, mapping, isId, onChange }: ColumnRowProps) {
  if (isId)
    return (
      <span className="inline-flex h-8 items-center text-xs text-primary" title="In How the unit looks: $unit.id">
        each unit&apos;s id
      </span>
    );
  return (
    <Input
      list={mapping.type === "set" ? "set-column-names" : "unit-field-names"}
      aria-label={`Field of ${header}`}
      className="h-8 w-44 text-xs"
      placeholder="not uploaded"
      value={mapping.field}
      onChange={(e) => onChange({ field: e.target.value.trim() })}
    />
  );
}

/** The column's type: inferred from its values, or the study's field's (which keeps its type). */
function ColumnType({ header, mapping, existing, onChange }: ColumnRowProps) {
  if (existing)
    return (
      <span
        className="inline-flex h-8 items-center gap-1 text-muted-foreground"
        title="A field of this study keeps its type (the Fields panel changes it)"
      >
        {fieldTypeLabel(existing.type)} <span className="text-[10px]">(existing field)</span>
      </span>
    );
  return (
    <select
      aria-label={`Type of ${header}`}
      className={selectClass}
      value={mapping.type}
      onChange={(e) => onChange({ type: e.target.value as ColumnType })}
    >
      {COLUMN_TYPES.map((t) => (
        <option key={t} value={t}>
          {t === "set" ? "set column" : fieldTypeLabel(t)}
        </option>
      ))}
    </select>
  );
}

/** Whether an uploaded column is fine, or what is wrong with it. */
function ColumnCheck({ isId, problem }: ColumnRowProps) {
  if (problem && !isId)
    return (
      <span className="flex items-start gap-1 text-destructive">
        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        {problem}
      </span>
    );
  return <Check className="mt-1.5 h-3.5 w-3.5 text-primary" aria-label="OK" />;
}
