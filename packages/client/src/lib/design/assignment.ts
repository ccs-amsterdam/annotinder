import { type DistributionMode, type Invite, type SetGroupResponse } from "@annotinder/contracts";

// Who gets which units (docs/architecture.md §6), as the editor shows it:
// the study's distribution (the Coders page), narrowed by the experiment
// that selects units (`condition_set`).

/** A role column's values (its sets). */
export function columnValues(groups: readonly SetGroupResponse[], column: string): string[] {
  return (groups.find((g) => g.name === column)?.sets ?? []).map((s) => s.name);
}

/** What the loop's Units settings need to know of the study and the rest of the design. */
export interface LoopUnitsContext {
  /** Who codes, and how they get in: the study's (a crowd's while it isn't chosen). */
  invite: Invite;
  /** Which units a coder gets (the Coders page's draft). */
  mode: DistributionMode;
  /** The experiment whose condition selects units (`condition_set`), if any. */
  condition: string | null;
}

const WHOSE: Record<DistributionMode, string> = {
  all: "Every coder gets all units",
  own: "An expert coder gets the units of their coder set",
  divided: "Units are divided among the coders while they code",
};

/** A loop's units in one line: whose they are (the study's distribution, narrowed to the condition), and the loop's part. */
export function shareSummary({ mode, condition }: Pick<LoopUnitsContext, "mode" | "condition">, part?: string): string {
  const whose = WHOSE[mode] + (condition ? `, of their condition (${condition})` : "");
  if (part === undefined) return `${whose}.`;
  return `${whose}; this loop only those of part “${part}”.`;
}
