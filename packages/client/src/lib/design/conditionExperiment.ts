import { selectsUnits, type TopLevelItem } from "@annotinder/contracts";

/** The experiment that selects units in a design's items, if any (its name). */
export function unitsCondition(items: readonly unknown[]): string | null {
  const found = items.find(selectsUnits);
  return found ? found.name : null;
}

/** A name not used by a top-level item yet: `condition`, else `condition_2`, ... */
function freeName(items: readonly TopLevelItem[], base: string): string {
  const used = new Set(items.map((i) => (i as { name?: string }).name));
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}

/**
 * The design's items with an experiment at the start whose conditions
 * select units (the condition set's values, balanced over the coders).
 */
export function withUnitsCondition(items: readonly TopLevelItem[]): TopLevelItem[] {
  const experiment = {
    type: "experiment",
    name: freeName(items, "condition"),
    variable: { type: "experiment", draw: "balanced", selectsUnits: true },
  } as TopLevelItem;
  return [experiment, ...items];
}
