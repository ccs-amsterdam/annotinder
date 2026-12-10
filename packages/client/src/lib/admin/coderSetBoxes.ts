import type { CoderResponse, CoderSet } from "@annotinder/contracts";

// The Coders tab's set boxes (docs/client.md §7, "Coders"): the sets of
// `coder_set` each coder has, in the order they code them, and the sets
// nobody has. Who has a set is live; the sets' units are a draft.

/** Names in a natural order: set2 before set10. */
export const naturalCompare = (a: string, b: string): number =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/** A coder's sets, in the order they code them. */
export function setsOfCoder(coder: CoderResponse, sets: readonly CoderSet[]): CoderSet[] {
  const byName = new Map(sets.map((s) => [s.name, s]));
  return coder.sets.flatMap((name) => byName.get(name) ?? []);
}

/** The sets nobody has, by name. */
export const unassignedSets = (sets: readonly CoderSet[]): CoderSet[] =>
  sets.filter((s) => s.coder === null).sort((a, b) => naturalCompare(a.name, b.name));

/** A set's units: as deployed, or (not deployed yet) in the draft. */
export const setSize = (set: CoderSet): number => set.units ?? set.draftUnits ?? 0;

/** How much of a set its coder answered, 0 to 1. */
export const setProgress = (set: CoderSet): number => (setSize(set) > 0 ? Math.min(1, set.done / setSize(set)) : 0);

/** What a set's box says about its units: "12 / 40", or that it isn't deployed or will change. */
export function setUnitsText(set: CoderSet): string {
  if (set.units === null) return `${set.draftUnits ?? 0} (not deployed)`;
  const text = `${set.done} / ${set.units}`;
  if (set.draftUnits === null) return `${text} (gone from the draft)`;
  return set.draftUnits !== set.units ? `${text} (draft: ${set.draftUnits})` : text;
}

/** Whether a set can move to another coder: nobody started it. */
export const movable = (set: CoderSet): boolean => !set.started;

/** The drag data type of a set (the browser's own drag and drop). */
export const SET_DRAG_TYPE = "application/x-annotinder-coder-set";
