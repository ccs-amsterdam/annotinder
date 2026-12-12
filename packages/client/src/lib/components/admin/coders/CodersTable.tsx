import type { ReactNode } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { coderLabel, DEFAULT_BLOCK_MESSAGE, type CoderResponse } from "@annotinder/contracts";
import {
  ACCESS_LABELS,
  CODER_COLUMN_LABELS,
  coderColumns,
  nextSort,
  unitsText,
  type CoderColumn,
  type CoderSort,
} from "../../../admin/codersTable";
import { formatWhen } from "../../../admin/format";
import { CODER_UNITS_LABELS, JOINED_BY_LABELS } from "../../../admin/join";
import { CoderName } from "./CoderName";
import { DraftMarker } from "./DraftMarker";
import { usePage } from "../usePage";

const NUMBERS: CoderColumn[] = ["units", "unitsDraft"];
const align = (column: CoderColumn) => (NUMBERS.includes(column) ? "text-right" : "text-left");

/**
 * The study's coders, a row each: who they are (with a mark while they are
 * coding now), how they joined, how they get units, the units they coded (of their set's; the draft's set while it
 * differs, with a marker), whether they can code (Access), and when they
 * were last active. Every column sorts; `actions`: a row's buttons.
 */
export function CodersTable({
  coders,
  sort,
  onSort,
  actions,
}: {
  /** In the table's order. */
  coders: CoderResponse[];
  sort: CoderSort;
  onSort: (sort: CoderSort) => void;
  actions: (coder: CoderResponse) => ReactNode;
}) {
  const columns = coderColumns(coders);
  const { rows: pageRows, pager } = usePage(coders);
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/50 text-xs text-muted-foreground">
              {columns.map((column) => (
                <ColumnHeader key={column} column={column} sort={sort} onSort={onSort} />
              ))}
              <th className="p-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((coder) => (
              <tr key={coder.coder} className="border-b last:border-0">
                {columns.map((column) => (
                  <td key={column} className={`p-2 ${align(column)}`}>
                    <CoderCell coder={coder} column={column} />
                  </td>
                ))}
                <td className="p-2 text-right whitespace-nowrap">{actions(coder)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pager}
    </div>
  );
}

/** A column's header: a click sorts by it, another turns the order round. */
function ColumnHeader({
  column,
  sort,
  onSort,
}: {
  column: CoderColumn;
  sort: CoderSort;
  onSort: (sort: CoderSort) => void;
}) {
  const sorted = sort.column === column;
  const Arrow = sort.descending ? ArrowDown : ArrowUp;
  return (
    <th
      scope="col"
      className={`p-2 font-medium ${align(column)}`}
      aria-sort={sorted ? (sort.descending ? "descending" : "ascending") : "none"}
    >
      <button
        type="button"
        className="inline-flex cursor-pointer items-center gap-1 hover:text-foreground"
        onClick={() => onSort(nextSort(sort, column))}
      >
        {CODER_COLUMN_LABELS[column]}
        {sorted && <Arrow className="h-3 w-3" aria-hidden="true" />}
      </button>
    </th>
  );
}

/** A coder's value in a column, as the table shows it. */
function CoderCell({ coder, column }: { coder: CoderResponse; column: CoderColumn }) {
  if (column === "coder")
    return (
      <>
        <CoderName id={coder.coder} label={coderLabel(coder)} />
        {coder.codingNow && <CodingNowBadge />}
      </>
    );
  if (column === "access") return <AccessCell coder={coder} />;
  if (column === "joined") return <span className="whitespace-nowrap">{JOINED_BY_LABELS[coder.joinedBy]}</span>;
  if (column === "distribution") return <span>{CODER_UNITS_LABELS[coder.distribution]}</span>;
  if (column === "email") return <EmailCell coder={coder} />;
  if (column === "pseudonym") return <span className="text-muted-foreground">{coder.pseudonym}</span>;
  if (column === "lastActive") return <span className="whitespace-nowrap">{formatWhen(coder.lastActive)}</span>;
  if (column === "units") return <span className="tabular-nums">{unitsText(coder)}</span>;
  return (
    <span className="tabular-nums">
      {coder.assignedDraft ?? "–"}
      {coder.draftDiffers && <DraftMarker coder={coderLabel(coder)} />}
    </span>
  );
}

/** Marks a coder who has the coding screen open now. */
function CodingNowBadge() {
  return (
    <span
      className="ml-1.5 inline-flex items-center gap-1 text-xs whitespace-nowrap text-emerald-700 dark:text-emerald-400"
      title="The coding screen is open now"
    >
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      Coding now
    </span>
  );
}

/** Whether a coder can code; a blocked one marked, with when and their message on hover. */
function AccessCell({ coder }: { coder: CoderResponse }) {
  const label = ACCESS_LABELS[coder.access];
  if (!coder.blockedAt) return <span className="whitespace-nowrap">{label}</span>;
  const message = coder.blockMessage ?? DEFAULT_BLOCK_MESSAGE;
  return (
    <span
      className="rounded bg-destructive/15 px-1.5 py-0.5 text-xs whitespace-nowrap text-destructive"
      title={`Blocked on ${new Date(coder.blockedAt).toLocaleString()}. They are told: ${message}`}
    >
      {label}
    </span>
  );
}

/**
 * A coder's email address, and whether it is confirmed: the coder signed in
 * with it (when: on hover).
 */
function EmailCell({ coder }: { coder: CoderResponse }) {
  if (!coder.email) return <span className="text-muted-foreground">–</span>;
  const at = coder.emailVerifiedAt;
  return (
    <span className="text-muted-foreground">
      {coder.email}
      {at ? (
        <span
          className="ml-1.5 text-xs whitespace-nowrap text-emerald-700 dark:text-emerald-400"
          title={`Signed in with this address on ${new Date(at).toLocaleString()}`}
        >
          confirmed
        </span>
      ) : (
        <span
          className="ml-1.5 text-xs whitespace-nowrap text-muted-foreground/70"
          title="Not signed in with this address yet"
        >
          not confirmed
        </span>
      )}
    </span>
  );
}
