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
  /** Random groups whose groups get units (`condition_set`), the first by name; null: none. */
  condition: string | null;
}

const WHOSE: Record<Distribution["mode"], string> = {
  all: "Every coder gets all units",
  own: "Each coder gets the units of their set",
  divided: "Coders get units that still need coders",
  mixed: "Each coder gets units their own way (Mixed)",
};

/** A loop's units in one line: whose they are (the study's distribution, narrowed to the condition), and the loop's part. */
export function shareSummary({ mode, condition }: Pick<LoopUnitsContext, "mode" | "condition">, part?: string): string {
  const whose = WHOSE[mode] + (condition ? `, of their condition (${condition})` : "");
  if (part === undefined) return `${whose}.`;
  return `${whose}; these unit questions only those of part “${part}”.`;
}
