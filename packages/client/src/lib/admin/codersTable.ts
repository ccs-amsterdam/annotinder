import { coderLabel, signsIn, type CoderAccess, type CoderResponse, type UnassignedUnits } from "@annotinder/contracts";
import { JOINED_BY_LABELS } from "./studyKind";

// The Coders page's table (docs/client.md §7, "Coders"): which coders and
// columns it shows, and its order.

/**
 * The table's columns, by what they show. `coder`: the id, and how
 * researchers see the coder (`coderLabel`: name, email address, participant
 * id or pseudo-ID). `joined`: how they came in; `units`: the units they did (of their set's, with one); `access`:
 * whether they can code (contracts `CoderAccess`); `lastSession`: when they
 * were last there, or "Coding now". A team's: `uncoded`, the
 * units of their set they haven't coded, with + and − (I assign them);
 * `maxUnits`, the most units they get (units divided automatically).
 */
export type CoderColumn =
  | "coder"
  | "email"
  | "joined"
  | "pseudoId"
  | "units"
  | "uncoded"
  | "maxUnits"
  | "unitsDraft"
  | "access"
  | "lastSession";

export const CODER_COLUMN_LABELS: Record<CoderColumn, string> = {
  coder: "Coder",
  email: "Email",
  joined: "Joined",
  pseudoId: "Pseudo-ID",
  units: "Coded",
  uncoded: "Uncoded",
  maxUnits: "Max units",
  unitsDraft: "Set (draft)",
  access: "Access",
  lastSession: "Last session",
};

/**
 * How a coder came in: a team's coder who left is "Left", and one added
 * who hasn't joined yet (on the join screen) is "Invited".
 */
export function joinedLabel(coder: Pick<CoderResponse, "joinedBy" | "joinedAt" | "leftAt">): string {
  if (coder.leftAt) return "Left";
  if (coder.joinedBy === "invited" && !coder.joinedAt) return "Invited";
  return JOINED_BY_LABELS[coder.joinedBy];
}

/** How the table names a coder's access. */
export const ACCESS_LABELS: Record<CoderAccess, string> = {
  open: "Open",
  finished: "Finished",
  screened_out: "Screened out",
  blocked: "Blocked",
  paused: "Paused",
  timed_out: "Time's up",
};

/**
 * The columns: Email shows when a coder signs in, and Set (draft) while
 * the draft gives a coder other units than the deployed set; `extra` (a
 * team's) after Coded.
 */
export function coderColumns(coders: readonly CoderResponse[], extra: readonly CoderColumn[] = []): CoderColumn[] {
  const email = coders.some((c) => signsIn(c.joinedBy));
  const draft = coders.some((c) => c.draftDiffers);
  return [
    "coder",
    ...(email ? ["email" as const] : []),
    "joined",
    "pseudoId",
    "units",
    ...extra,
    ...(draft ? ["unitsDraft" as const] : []),
    "access",
    "lastSession",
  ];
}

/** Whether a coder has units in their set (a team's coder): their progress is a share of it. */
const hasSet = (coder: CoderResponse) => !!coder.assigned;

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

const TEXT_COLUMNS: CoderColumn[] = ["coder", "email", "joined", "pseudoId", "access"];

/** The order after a click on a column's header: the other way round, or a new column (texts A to Z, numbers and dates highest first). */
export function nextSort(current: CoderSort, column: CoderColumn): CoderSort {
  if (current.column === column) return { column, descending: !current.descending };
  return { column, descending: !TEXT_COLUMNS.includes(column) };
}

/** How far a coder is: the share of their set done (a coder with a set), or the units done. */
const progress = (coder: CoderResponse) => (hasSet(coder) && coder.assigned ? coder.done / coder.assigned : coder.done);

/** A column's values that only the page knows (a team's draft, the study's numbers), to sort by. */
export type SortValues = Partial<Record<CoderColumn, (coder: CoderResponse) => number | null>>;

/** When a coder was last there, to compare: now while they are coding. */
const lastSeen = (coder: CoderResponse) =>
  coder.codingNow ? Date.now() : coder.lastSession ? new Date(coder.lastSession).getTime() : null;

/** A coder's value in a column, to compare: a text, a number, or null without one. */
function sortValue(coder: CoderResponse, column: CoderColumn, values: SortValues): string | number | null {
  const known = values[column];
  if (known) return known(coder);
  if (column === "units") return progress(coder);
  if (column === "joined") return joinedLabel(coder);
  if (column === "access") return ACCESS_LABELS[coder.access];
  if (column === "uncoded") return coder.remaining;
  if (column === "lastSession") return lastSeen(coder);
  const value = column === "coder" ? coderLabel(coder) : column === "unitsDraft" ? coder.assignedDraft : coder[column];
  if (value === null || value === undefined) return null;
  return typeof value === "string" ? value.toLowerCase() : (value as number);
}

const compare = (a: string | number, b: string | number) =>
  typeof a === "string" && typeof b === "string" ? a.localeCompare(b) : Number(a) - Number(b);

/** The coders in the table's order. Coders without a value come last either way; equal ones are in the order of their ids. */
export function sortCoders(
  coders: readonly CoderResponse[],
  sort: CoderSort,
  values: SortValues = {},
): CoderResponse[] {
  const direction = sort.descending ? -1 : 1;
  return [...coders].sort((a, b) => {
    const [x, y] = [sortValue(a, sort.column, values), sortValue(b, sort.column, values)];
    if (x === null || y === null) return Number(x === null) - Number(y === null) || a.coder.localeCompare(b.coder);
    return direction * compare(x, y) || a.coder.localeCompare(b.coder);
  });
}

const DIVIDE = "Assign them to coders (Uncoded in the coders table), then deploy the units.";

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
