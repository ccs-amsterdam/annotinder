import type { ReactNode } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { coderLabel, DEFAULT_BLOCK_MESSAGE, type CoderResponse } from "@annotinder/contracts";
import {
  ACCESS_LABELS,
  CODER_COLUMN_LABELS,
  nextSort,
  unitsText,
  type CoderColumn,
  type CoderSort,
} from "../../../admin/codersTable";
import { formatWhen } from "../../../admin/format";
import { JOINED_BY_LABELS } from "../../../admin/studyKind";
import { RowMenu } from "../../lists/RowMenu";
import { useRowMenu } from "../../lists/useRowMenu";
import { SelectBox } from "../../lists/SelectBox";
import type { ListAction } from "../../lists/listAction";
import type { Selection } from "../../lists/useSelection";
import { CoderName } from "./CoderName";
import { DraftMarker } from "./DraftMarker";
import { usePage } from "../usePage";

const NUMBERS: CoderColumn[] = ["units", "uncoded", "maxUnits", "unitsDraft"];

/** Cells the page draws itself (a team's columns: they show its draft, and its numbers). */
export type CoderCells = Partial<Record<CoderColumn, (coder: CoderResponse) => ReactNode>>;
const align = (column: CoderColumn) => (NUMBERS.includes(column) ? "text-right" : "text-left");

/**
 * The study's coders, a row each: who they are, how they joined, how they
 * get units, the units they coded (of their set's; the draft's set while it
 * differs, with a marker), whether they can code (Access), and their last
 * session (when they were last there, or "Coding now"). Every column sorts. A list as docs/client.md, "Lists",
 * describes: a checkbox per row (`selection`), and each row's menu
 * (`actions`).
 */
export function CodersTable({
  coders,
  columns,
  sort,
  onSort,
  selection,
  actions,
  cells = {},
}: {
  /** In the table's order. */
  coders: CoderResponse[];
  /** The columns (`coderColumns`). */
  columns: CoderColumn[];
  sort: CoderSort;
  onSort: (sort: CoderSort) => void;
  selection: Selection;
  actions: (coder: CoderResponse) => ListAction[];
  cells?: CoderCells;
}) {
  const { rows: pageRows, pager } = usePage(coders);
  return (
    <div className="flex flex-col gap-2">
      <div className="overflow-x-auto rounded-lg border">
        <table aria-label="Coders" className="w-full text-sm">
          <thead>
            <tr className="border-b bg-muted/50 text-xs text-muted-foreground">
              <th className="w-8 p-2">
                <SelectBox aria-label="Select all coders" {...selection.allCheckboxProps()} />
              </th>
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
              <CoderRow
                key={coder.coder}
                coder={coder}
                columns={columns}
                selection={selection}
                actions={actions}
                cells={cells}
              />
            ))}
          </tbody>
        </table>
      </div>
      {pager}
    </div>
  );
}

/** A coder's row: its checkbox, the columns, and its menu (also by right-click, keyboard and long press). */
function CoderRow({
  coder,
  columns,
  selection,
  actions,
  cells,
}: {
  coder: CoderResponse;
  columns: CoderColumn[];
  selection: Selection;
  actions: (coder: CoderResponse) => ListAction[];
  cells: CoderCells;
}) {
  const { rowProps, menu } = useRowMenu({ onLongPress: () => selection.startSelecting(coder.coder) });
  const label = coderLabel(coder);
  const selected = selection.isSelected(coder.coder);
  return (
    <tr
      {...rowProps}
      {...selection.rowProps(coder.coder)}
      className={`border-b last:border-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${selected ? "bg-primary/5" : ""}`}
    >
      <td className="w-8 p-2">
        <SelectBox aria-label={`Select ${label}`} {...selection.checkboxProps(coder.coder)} />
      </td>
      {columns.map((column) => (
        <td key={column} className={`p-2 ${align(column)}`}>
          {cells[column]?.(coder) ?? <CoderCell coder={coder} column={column} />}
        </td>
      ))}
      <td className="p-2 text-right whitespace-nowrap">
        <RowMenu label={`Actions for ${label}`} actions={actions(coder)} {...menu} />
      </td>
    </tr>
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
  if (column === "coder") return <CoderName id={coder.coder} label={coderLabel(coder)} />;
  if (column === "access") return <AccessCell coder={coder} />;
  if (column === "joined") return <span className="whitespace-nowrap">{JOINED_BY_LABELS[coder.joinedBy]}</span>;
  if (column === "email") return <EmailCell coder={coder} />;
  if (column === "pseudoId") return <span className="text-muted-foreground">{coder.pseudoId}</span>;
  if (column === "lastSession")
    return coder.codingNow ? (
      <CodingNowBadge />
    ) : (
      <span className="whitespace-nowrap">{formatWhen(coder.lastSession)}</span>
    );
  if (column === "units") return <span className="tabular-nums">{unitsText(coder)}</span>;
  if (column === "uncoded") return <span className="tabular-nums">{coder.remaining ?? "–"}</span>;
  if (column === "maxUnits") return <span className="tabular-nums">{coder.maxUnits ?? "–"}</span>;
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
      className="inline-flex items-center gap-1 text-xs whitespace-nowrap text-emerald-700 dark:text-emerald-400"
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
 * (when: on hover). A coder without one is linked to no account yet.
 */
function EmailCell({ coder }: { coder: CoderResponse }) {
  if (!coder.email)
    return (
      <span className="text-muted-foreground" title="They join with their claim link">
        –{coder.account === "none" && <span className="ml-1.5 text-xs text-muted-foreground/70">not linked</span>}
      </span>
    );
  const at = coder.emailVerifiedAt;
  return (
    <span className="text-muted-foreground">
      {coder.email}
      {at ? (
        <span
          className="ml-1.5 text-xs whitespace-nowrap text-emerald-700 dark:text-emerald-400"
          title={`First signed in on ${new Date(at).toLocaleString()}`}
        >
          confirmed
        </span>
      ) : (
        <span className="ml-1.5 text-xs whitespace-nowrap text-muted-foreground/70" title="Not signed in yet">
          not confirmed
        </span>
      )}
    </span>
  );
}
