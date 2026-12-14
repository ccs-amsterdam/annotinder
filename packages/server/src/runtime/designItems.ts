import {
  STUDY_END_NAME,
  effectiveLoopUnits,
  forEachItem,
  innerItems,
  sessionItem,
  unitLoops,
  type AnyVariableType,
  type DesignItem,
  type EndItem,
  type ResolvedLoopUnits,
  type TopLevelItem,
  type UnitLoopItem,
  type VariableValue,
  type InLoopItem,
  type StopItem,
  loopStops,
} from "@annotinder/contracts";

// Lookups on the design items.

export interface LoopInfo {
  /** The loop's id (contracts `unitLoops`): how the coder API and distribution state refer to it. */
  key: string;
  loop: UnitLoopItem;
  variables: Map<string, AnyVariableType>;
  /** Which of the coder's units the loop shows, and where the test units go (contracts `effectiveLoopUnits`). */
  units: ResolvedLoopUnits;
  /** The same for a coder whose number of units isn't known (`openEnded`): divided units without a maximum per coder. */
  openUnits: ResolvedLoopUnits;
  /** Its “Stop this unit” items (contracts `loopStops`), each with the questions above it. */
  stops: LoopStop[];
}

/** A stop item of a loop, and the loop's questions above it (what a coder answers before reaching it). */
export interface LoopStop {
  item: StopItem;
  above: string[];
}

/** The design's unit loops. */
export function collectLoops(items: TopLevelItem[]): LoopInfo[] {
  return unitLoops(items).map(({ key, loop }) => {
    const variables = new Map<string, AnyVariableType>();
    collectQuestions(loop.children as DesignItem[], variables);
    const [units, openUnits] = [effectiveLoopUnits(loop, false), effectiveLoopUnits(loop, true)];
    return { key, loop, variables, units, openUnits, stops: stopsOf(loop.children) };
  });
}

/** A loop's stop items, each with the questions before it (also in branches). */
function stopsOf(children: readonly InLoopItem[]): LoopStop[] {
  return loopStops(children).map((item) => {
    const above = new Map<string, AnyVariableType>();
    collectQuestions(children.slice(0, children.indexOf(item)) as DesignItem[], above);
    return { item, above: [...above.keys()] };
  });
}

/**
 * Loops in which these answers finish a unit: every question of the loop
 * (in the current design) has a value (docs/architecture.md §8.2).
 */
export function finishedLoops(variables: Record<string, VariableValue>, loops: Iterable<LoopInfo>): LoopInfo[] {
  return [...loops].filter((info) => [...info.variables.keys()].every((name) => Object.hasOwn(variables, name)));
}

/**
 * What finished codings derived from annotations depend on: per loop, its
 * questions. If this doesn't change between deployments, codings can be kept.
 */
export function codingsSignature(loops: Iterable<LoopInfo>): string {
  return JSON.stringify([...loops].map((info) => [info.key, [...info.variables.keys()].sort()]).sort());
}

/** Coder-level (non-unit) variables: questions and experiments outside any unit_loop. */
export function collectCoderVariables(items: TopLevelItem[]): Map<string, AnyVariableType> {
  const variables = new Map<string, AnyVariableType>();
  collectQuestions(items, variables);
  return variables;
}

/** The variables of these items (also inside coder blocks and branches, not inside unit loops), by name. */
// Like contracts' `collectQuestions` without loops, but a repeated name's last item wins (names are unique once valid)
function collectQuestions(items: DesignItem[], into: Map<string, AnyVariableType>) {
  forEachItem<DesignItem>(items, (item) => {
    if (item.type === "branch" || item.type === "coder_block") return;
    if (item.type === "question" || item.type === "experiment") into.set(item.name, item.variable);
    return "skip";
  });
}

/** The value of a single-valued answer (e.g. a drawn random condition), as text. */
export function valueOf(answer: VariableValue | undefined): string | undefined {
  if (!answer || answer.skip) return undefined;
  const value = answer.values?.[0]?.value;
  return value === undefined ? undefined : String(value);
}

/** A coder variable holding one value, as stored for drawn random conditions. */
export function singleValue(value: string): VariableValue {
  return { done: true, skip: false, values: [{ value }] };
}

/** The `end` item with this name, anywhere in the design; `_end`: the study's normal end (the Study entry's `end`). */
export function findEndItem(items: readonly DesignItem[], name: string): EndItem | null {
  if (name === STUDY_END_NAME) {
    const end = sessionItem(items)?.end;
    return end ? ({ type: "end", name, outcome: "complete", ...end } as EndItem) : null;
  }
  for (const item of items) {
    if (item.type === "end" && item.name === name) return item;
    if ("children" in item) {
      const found = findEndItem(innerItems(item), name);
      if (found) return found;
    }
  }
  return null;
}
