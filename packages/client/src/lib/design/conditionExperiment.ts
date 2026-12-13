import {
  collectQuestions,
  designConditionLinks,
  withConditionSetGroups,
  type TopLevelItem,
} from "@annotinder/contracts";

/** The first Random groups in a design's items that give groups condition sets, if any (its name). */
export function unitsCondition(items: readonly unknown[]): string | null {
  return designConditionLinks(items)[0]?.name ?? null;
}

/** A name not used by a question yet: `condition`, else `condition_2`, ... */
function freeName(items: readonly TopLevelItem[], base: string): string {
  const used = collectQuestions(items).questions;
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}

/**
 * The design's items with a coder block at the start: Random groups with a
 * group per condition set (`sets`), each getting that set's units,
 * balanced over the coders.
 */
export function withUnitsCondition(items: readonly TopLevelItem[], sets: readonly string[]): TopLevelItem[] {
  const block: TopLevelItem = {
    type: "coder_block",
    children: [
      {
        type: "experiment",
        name: freeName(items, "condition"),
        variable: { type: "experiment", draw: "balanced", options: withConditionSetGroups([], sets) },
      },
    ],
  };
  return [block, ...items];
}
