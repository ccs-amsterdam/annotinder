import { CONDITION_SET } from "../sets.js";
import { forEachItem, loopKey } from "./walk.js";

// Who gets which units (docs/architecture.md §6): a session's units are
// those whose cells hold its values, in every set column a value is linked
// to (its share): the condition of the experiment that selects units
// (`condition_set`) for the loops after it in the flow. Where expert coders
// code their own units (the study's distribution), the server narrows that
// to the sets of `coder_set` the coder has.

/** A value that selects units: `name` (an experiment's condition) and its set column. */
export interface ShareColumn {
  name: string;
  column: string;
  /** An experiment's condition, assigned when reached; else a session value. */
  random?: boolean;
}

/** Whether an item is an experiment that selects units (`selectsUnits: true`). */
export function selectsUnits(item: unknown): item is { type: "experiment"; name: string } {
  const it = item as { type?: unknown; name?: unknown; variable?: { type?: unknown; selectsUnits?: unknown } } | null;
  return (
    it?.type === "experiment" &&
    typeof it.name === "string" &&
    it.variable?.type === "experiment" &&
    it.variable.selectsUnits === true
  );
}

/**
 * Per loop (by key, as `unitLoops`), the experiment that selects its units
 * if it comes before the loop (in the order of the flow).
 */
export function loopShareColumns(items: readonly unknown[]): Map<string, ShareColumn[]> {
  const randomShares: ShareColumn[] = [];
  const out = new Map<string, ShareColumn[]>();
  forEachItem<{ type?: unknown; name?: unknown; id?: unknown }>(items, (it) => {
    if (it.type === "unit_loop") out.set(loopKey(it), [...randomShares]);
    else if (selectsUnits(it) && !randomShares.some((r) => r.name === it.name))
      randomShares.push({ name: it.name, column: CONDITION_SET, random: true });
    if (it.type !== "branch") return "skip";
  });
  return out;
}
