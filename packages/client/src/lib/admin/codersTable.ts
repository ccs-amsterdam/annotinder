import {
  coderLabel,
  signsIn,
  type CoderAccess,
  type CoderResponse,
  type DistributionMode,
  type UnassignedUnits,
} from "@annotinder/contracts";
import { CODER_UNITS_LABELS, JOINED_BY_LABELS } from "./join";

// The Coders page's table (docs/client.md §7, "Coders"): which coders and
// columns it shows, and its order.

/**
 * The table's columns, by what they show. `coder`: the id, and how
 * researchers see the coder (`coderLabel`: name, email address, participant
 * id or pseudonym). `joined`: how they joined; `distribution`: how they get
 * units; `units`: the units they did (of their set's, with one); `access`:
 * whether they can code (contracts `CoderAccess`).
 */
export type CoderColumn =
  "coder" | "email" | "joined" | "pseudonym" | "distribution" | "units" | "unitsDraft" | "access" | "lastActive";

export const CODER_COLUMN_LABELS: Record<CoderColumn, string> = {
  coder: "Coder",
  email: "Email",
  joined: "Joined",
  pseudonym: "Pseudonym",
  distribution: "Units",
  units: "Coded",
  unitsDraft: "Set (draft)",
  access: "Access",
  lastActive: "Last active",
};

/** How the table names a coder's access. */
export const ACCESS_LABELS: Record<CoderAccess, string> = {
  open: "Open",
  finished: "Finished",
  screened_out: "Screened out",
  blocked: "Blocked",
  paused: "Paused",
};

/**
 * The columns: Email shows when a coder signs in, Units (how they get
 * units) when coders differ in it, from each other or from the setting for
 * new coders (`mode`, the draft's), and Set (draft) while the draft gives a
 * coder other units than the deployed set.
 */
export function coderColumns(coders: readonly CoderResponse[], mode?: DistributionMode): CoderColumn[] {
  const email = coders.some((c) => signsIn(c.joinedBy));
  const ways = new Set([...coders.map((c) => c.distribution), ...(mode ? [mode] : [])]);
  const draft = coders.some((c) => c.draftDiffers);
  return [
    "coder",
    ...(email ? ["email" as const] : []),
    "joined",
    "pseudonym",
    ...(ways.size > 1 ? ["distribution" as const] : []),
    "units",
    ...(draft ? ["unitsDraft" as const] : []),
    "access",
    "lastActive",
  ];
}

/** Whether a coder codes the units of their set: their progress is a share of it. */
const hasSet = (coder: CoderResponse) => coder.distribution === "own";

/** A coder's Coded: "done / assigned" (the units of their set), or what they did. */
export const unitsText = (coder: CoderResponse): string =>
  hasSet(coder) ? `${coder.done} / ${coder.assigned ?? 0}` : `${coder.done}`;

/** The table's order: a column, upwards or downwards. */
export interface CoderSort {
  column: CoderColumn;
  descending: boolean;
}

/** Who is least far first. */
export const DEFAULT_CODER_SORT: CoderSort = { column: "units", descending: false };

const TEXT_COLUMNS: CoderColumn[] = ["coder", "email", "joined", "pseudonym", "distribution", "access"];

/** The order after a click on a column's header: the other way round, or a new column (texts A to Z, numbers and dates highest first). */
export function nextSort(current: CoderSort, column: CoderColumn): CoderSort {
  if (current.column === column) return { column, descending: !current.descending };
  return { column, descending: !TEXT_COLUMNS.includes(column) };
}

/** How far a coder is: the share of their set done (a coder with a set), or the units done. */
const progress = (coder: CoderResponse) => (hasSet(coder) && coder.assigned ? coder.done / coder.assigned : coder.done);

/** A coder's value in a column, to compare: a text, a number, or null without one. */
function sortValue(coder: CoderResponse, column: CoderColumn): string | number | null {
  if (column === "units") return progress(coder);
  if (column === "joined") return JOINED_BY_LABELS[coder.joinedBy];
  if (column === "distribution") return CODER_UNITS_LABELS[coder.distribution];
  if (column === "access") return ACCESS_LABELS[coder.access];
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
 * What to say about units in no coder's set, and what to do about it; null
 * when every unit is in one. `ownSets`: coders get the units of their set
 * (the draft distribution); otherwise nothing is said.
 */
export function unassignedText(unassigned: UnassignedUnits, ownSets: boolean): string | null {
  if (!ownSets) return null;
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
