import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HelpButton } from "../../../help/HelpButton";
import { CSV_FORMULA_ADVICE, CSV_FORMULA_WARNING } from "../../../admin/exportReadme";

/** What the zip holds, behind an info button. */
export function ZipContents() {
  return (
    <HelpButton label="What's in the zip">
      <ul className="list-disc pl-4">
        <li>
          <strong>annotations.csv</strong>: a row per unit and coder, with a column per question (a scale: per item)
        </li>
        <li>
          <strong>sessions.csv</strong>: a row per coder session: link, coder id, how it ended, and the answers to
          survey questions
        </li>
        <li>
          <strong>coders.csv</strong>: the study&apos;s coders, also the ones who haven&apos;t started: coder id, how
          they joined and get units, pseudoId, and the details you chose (name, email address, participant id or its
          hash)
        </li>
        <li>
          <strong>devices.csv</strong>: the devices coders used (phone, tablet or desktop, browser, operating system)
        </li>
        <li>
          <strong>timings.csv</strong>: how long coders took per question, as their browser measured it, with the
          server&apos;s own measure
        </li>
        <li>
          <strong>display_changes.csv</strong>: how each coder&apos;s screen looked (keys for answers, width, theme), a
          row per change
        </li>
        <li>
          <strong>reset_answers.csv</strong>: answers that were reset, if you include them (Download settings)
        </li>
        <li>
          <strong>deleted_coders.csv</strong>: coders whose data was deleted; delete them from earlier downloads too
        </li>
        <li>
          <strong>units.csv</strong>: the units as coders saw them, a row per version (a unit replaced after it was
          coded has several)
        </li>
        <li>
          <strong>sets.csv</strong>: a row per unit per set it is in (parts, groups, coders, test units), with its
          position in an ordered set
        </li>
        <li>
          <strong>variables.csv</strong>: per design version, each question&apos;s options and labels
        </li>
        <li>
          <strong>designs/v&lt;n&gt;.json</strong>: each design version as a whole, with the AnnoTinder version it ran
          on
        </li>
        <li>
          <strong>README.txt</strong>: what the columns mean
        </li>
      </ul>
      <p className="mt-2">
        As CSV files (UTF-8), or as one Excel workbook with a sheet per table. Scripts (R, Python) can get the same data
        from the API with an API key (account menu).
      </p>
    </HelpButton>
  );
}

export type Format = "csv" | "xlsx";

/** CSV files or one Excel workbook. */
export function FormatChoice({ format, onChange }: { format: Format; onChange: (format: Format) => void }) {
  return (
    <fieldset className="flex items-center gap-3 text-sm" aria-label="File format">
      {(
        [
          ["csv", "CSV", "Plain CSV files: for R, Python, SPSS. Not for opening in a spreadsheet"],
          ["xlsx", "Excel (.xlsx)", "One workbook, a sheet per table: safe to open in a spreadsheet"],
        ] as const
      ).map(([value, label, title]) => (
        <label key={value} className="flex items-center gap-1.5" title={title}>
          <input type="radio" name="format" checked={format === value} onChange={() => onChange(value)} />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

/** Why CSV files are risky to open in a spreadsheet, and what to do instead. */
export function CsvWarning() {
  return (
    <p role="note" className="flex gap-2 rounded-md border border-amber-500/60 bg-amber-500/10 p-2.5 text-sm">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
      <span>
        {CSV_FORMULA_WARNING} {CSV_FORMULA_ADVICE}
      </span>
    </p>
  );
}

/** The folded-away settings: label columns, reset answers, and the raw export. */
export function DownloadSettings({
  withLabels,
  onWithLabels,
  withReset,
  onWithReset,
  busy,
  onDownloadRaw,
}: {
  withLabels: boolean;
  onWithLabels: (on: boolean) => void;
  withReset: boolean;
  onWithReset: (on: boolean) => void;
  busy: boolean;
  onDownloadRaw: () => void;
}) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-muted-foreground select-none hover:text-foreground">
        Download settings
      </summary>
      <div className="mt-2 flex flex-col gap-2 pl-1">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={withLabels} onChange={(e) => onWithLabels(e.target.checked)} />
          Add label columns (the label each coder saw)
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={withReset} onChange={(e) => onWithReset(e.target.checked)} />
          Include answers that were reset (reset_answers)
        </label>
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" disabled={busy} onClick={onDownloadRaw}>
            Raw export
          </Button>
          <HelpButton label="About the raw export">
            The data as the server keeps it, for scripts: a zip with a JSON-lines file per table (answers, units,
            coders, design versions, ...) and manifest.json. R: <code>jsonlite::stream_in</code>; Python:{" "}
            <code>pandas.read_json(..., lines=True)</code>. Labels and wide tables are up to you.
          </HelpButton>
        </div>
      </div>
    </details>
  );
}
