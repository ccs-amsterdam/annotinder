import { coderLabel, type CoderKind, type CoderResponse, type UnassignedUnits } from "@annotinder/contracts";

// The Coders page's table (docs/client.md §7, "Coders"): which coders and
// columns it shows, and its order.

/**
 * The table's columns, by the coder's field they show. `coder`: the id, and
 * how researchers see the coder (`coderLabel`: name, email address,
 * participant id or pseudonym).
 */
export type CoderColumn = "coder" | "email" | "pseudonym" | "units" | "unitsDraft" | "lastActive";

export const CODER_COLUMN_LABELS: Record<CoderColumn, string> = {
  coder: "Coder",
  email: "Email",
  pseudonym: "Pseudonym",
  units: "Units",
  unitsDraft: "Units (draft)",
  lastActive: "Last active",
};

/**
 * The columns: a crowd's coders have no address and no units of their own
 * (Units is what they did); expert coders' Units is "done / assigned", and
 * Units (draft) shows while the draft gives a coder other units.
 */
export function coderColumns(kind: CoderKind, coders: readonly CoderResponse[]): CoderColumn[] {
  if (kind === "crowd") return ["coder", "pseudonym", "units", "lastActive"];
  const draft = coders.some((c) => c.draftDiffers);
  return ["coder", "email", "pseudonym", "units", ...(draft ? ["unitsDraft" as const] : []), "lastActive"];
}

/** A coder's Units: "done / assigned" (an expert coder), or what they did. */
export const unitsText = (coder: CoderResponse): string =>
  coder.kind === "expert" ? `${coder.done} / ${coder.assigned ?? 0}` : `${coder.done}`;

/** The coders of one kind. */
export const codersOfKind = (coders: readonly CoderResponse[], kind: CoderKind): CoderResponse[] =>
  coders.filter((c) => c.kind === kind);

/** The table's order: a column, upwards or downwards. */
export interface CoderSort {
  column: CoderColumn;
  descending: boolean;
}

/** Who is least far first. */
export const DEFAULT_CODER_SORT: CoderSort = { column: "units", descending: false };

const TEXT_COLUMNS: CoderColumn[] = ["coder", "email", "pseudonym"];

/** The order after a click on a column's header: the other way round, or a new column (texts A to Z, numbers and dates highest first). */
export function nextSort(current: CoderSort, column: CoderColumn): CoderSort {
  if (current.column === column) return { column, descending: !current.descending };
  return { column, descending: !TEXT_COLUMNS.includes(column) };
}

/** How far a coder is: the share of their units done (an expert coder with units), or the units done. */
const progress = (coder: CoderResponse) =>
  coder.kind === "expert" && coder.assigned ? coder.done / coder.assigned : coder.done;

/** A coder's value in a column, to compare: a text, a number, or null without one. */
function sortValue(coder: CoderResponse, column: CoderColumn): string | number | null {
  if (column === "units") return progress(coder);
  const value = column === "coder" ? coderLabel(coder) : column === "unitsDraft" ? coder.assignedDraft : coder[column];
  if (value === null || value === undefined) return null;
  if (column === "lastActive") return new Date(value).getTime();
  return typeof value === "string" ? value.toLowerCase() : (value as number);
}

const compare = (a: string | number, b: string | number) =>
  typeof a === "string" && typeof b === "string" ? a.localeCompare(b) : Number(a) - Number(b);

/** The coders in the table's order. Coders without a value come last either way; equal ones are in the order of their ids. */
export function sortCoders(coders: readonly CoderResponse[], sort: CoderSort): CoderResponse[] {
  const direction = sort.descending ? -1 : 1;
  return [...coders].sort((a, b) => {
    const [x, y] = [sortValue(a, sort.column), sortValue(b, sort.column)];
    if (x === null || y === null) return Number(x === null) - Number(y === null) || a.coder.localeCompare(b.coder);
    return direction * compare(x, y) || a.coder.localeCompare(b.coder);
  });
}

const DIVIDE = "Divide them over the coders (A set per coder), then deploy the units.";

/**
 * What to say about units without a coder, and what to do about it; null
 * when every unit has one (or the study has no expert coders).
 */
export function unassignedText(unassigned: UnassignedUnits, kind: CoderKind): string | null {
  if (kind !== "expert") return null;
  const units = (n: number) => `${n} unit${n === 1 ? " has" : "s have"} no coder`;
  const live = unassigned.live ?? 0;
  if (live > 0 && unassigned.draft > 0) {
    const where =
      live === unassigned.draft
        ? `${units(live)}, deployed and in the draft`
        : `${units(live)} among the deployed units, and ${unassigned.draft} in the draft`;
    return `${where}: nobody codes them. ${DIVIDE}`;
  }
  if (live > 0)
    return `${units(live)} among the deployed units: nobody codes them. The draft gives every unit a coder: deploy the units to apply it.`;
  if (unassigned.draft > 0) return `${units(unassigned.draft)} in the draft. ${DIVIDE}`;
  return null;
}
