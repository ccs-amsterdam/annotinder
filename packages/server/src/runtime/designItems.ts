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
  type Distribution,
  own,
} from "@annotinder/contracts";

// Lookups on the design items.

export interface LoopInfo {
  /** The loop's id (contracts `unitLoops`): how the coder API and distribution state refer to it. */
  key: string;
  loop: UnitLoopItem;
  variables: Map<string, AnyVariableType>;
  /** Which of the coder's units the loop shows, and where the test units go (contracts `effectiveLoopUnits`). */
  units: ResolvedLoopUnits;
  /** The study divides units among coders (`Distribution` mode `divided`): drawn from queues, counting every coder. */
  divided: boolean;
  /** The agreement question asked in this loop (`Divide.until.questions`), if any: what finished codings keep. */
  agreement: string[];
}

export function collectLoops(items: TopLevelItem[], distribution: Distribution): LoopInfo[] {
  const divide = distribution.mode === "divided" ? distribution.divide : null;
  // Divided without a maximum per coder: how many units a coder gets isn't known
  const openEnded = !!divide && divide.unitsPerCoder?.max === undefined;
  return unitLoops(items).map(({ key, loop }) => {
    const variables = new Map<string, AnyVariableType>();
    collectQuestions(loop.children as DesignItem[], variables);
    const agreement = (divide?.until?.questions ?? []).filter((q) => variables.has(q));
    return { key, loop, variables, units: effectiveLoopUnits(loop, openEnded), divided: !!divide, agreement };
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
 * questions, whether units are divided, and its agreement question. If
 * this doesn't change between deployments, codings can be kept.
 */
export function codingsSignature(loops: Iterable<LoopInfo>): string {
  return JSON.stringify(
    [...loops].map((info) => [info.key, [...info.variables.keys()].sort(), info.divided, info.agreement]).sort(),
  );
}

/** Coder-level (non-unit) variables: questions and experiments outside any unit_loop. */
export function collectCoderVariables(items: TopLevelItem[]): Map<string, AnyVariableType> {
  const variables = new Map<string, AnyVariableType>();
  collectQuestions(items, variables);
  return variables;
}

/** The variables of these items (also inside branches, not inside unit loops), by name. */
// Like contracts' `collectQuestions` without loops, but a repeated name's last item wins (names are unique once valid)
function collectQuestions(items: DesignItem[], into: Map<string, AnyVariableType>) {
  forEachItem<DesignItem>(items, (item) => {
    if (item.type === "branch") return;
    if (item.type !== "unit_loop" && item.type !== "end" && item.type !== "session" && item.type !== "layout")
      into.set(item.name, item.variable);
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

/** A canonical string of a variable's answer (its values, per item), used to test agreement between coders. */
export function agreementKey(variables: Record<string, VariableValue>, variable: string): string | null {
  const answer = own(variables, variable);
  if (!answer || answer.skip || !answer.values?.length) return null;
  return answer.values
    .map((v) => `${v.item ?? ""}:${JSON.stringify(v.value)}`)
    .sort()
    .join("|");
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
