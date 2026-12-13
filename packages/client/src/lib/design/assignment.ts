import { type Distribution, type SetGroupResponse } from "@annotinder/contracts";

// Who gets which units (docs/architecture.md §6), as the editor shows it:
// the study's distribution (Settings), narrowed by Random groups
// whose groups get the units of a condition set (`condition_set`).

/** A role column's values (its sets). */
export function columnValues(groups: readonly SetGroupResponse[], column: string): string[] {
  return (groups.find((g) => g.name === column)?.sets ?? []).map((s) => s.name);
}

/** What the loop's Units settings need to know of the study and the rest of the design. */
export interface LoopUnitsContext {
  /** How coders get units (the draft in Settings). */
  mode: Distribution["mode"];
  /** The Random groups before the block whose groups get units (`condition_set`), by name. */
  conditions: string[];
  /** How many units the study has (undefined: not known yet). */
  unitCount?: number;
}

const WHOSE: Record<Distribution["mode"], string> = {
  all: "Every coder gets all units",
  own: "Each coder gets the units of their set",
  divided: "Coders get units that still need coders",
  mixed: "Each coder gets units their own way (Mixed)",
};

/** A unit block's units in one line: whose they are (the study's distribution, narrowed by the groups), and the block's part. */
export function shareSummary(
  { mode, conditions }: Pick<LoopUnitsContext, "mode" | "conditions">,
  part?: string,
): string {
  const whose = WHOSE[mode] + (conditions.length > 0 ? `, of their groups (${conditions.join(", ")})` : "");
  if (part === undefined) return `${whose}.`;
  return `${whose}; this block only those of part “${part}”.`;
}
