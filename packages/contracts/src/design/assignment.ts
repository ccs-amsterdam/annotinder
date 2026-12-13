import { CODER_SET } from "../sets.js";
import type { ExperimentOption } from "./variableTypes.js";
import { forEachItem, holdsCoderItems, loopKey } from "./walk.js";

// Who gets which units (docs/architecture.md §6). The coder (`coder_set`)
// holds for every loop of a coder who codes their own units (how the coder
// gets units, added by the server). Random groups link groups to condition
// sets (an option's `units`: a value of `condition_set`): in the loops after
// such an item, a coder gets the units of every condition set they are
// linked to, and the units without a condition set. A group without a link
// gets no units of its own. A condition set is linked once at most.

/** A session value that selects units by a set column: the coder's own units (`coder_set`). */
export interface ShareColumn {
  name: string;
  column: string;
}

/** The coder's own units (`coder_set`): a share column for a coder who codes their own units. */
export const CODER_SHARE: ShareColumn = { name: "coder", column: CODER_SET };

/** A Random groups item that links groups to condition sets: its name, and group (value) -> condition set. */
export interface ConditionLinks {
  name: string;
  sets: Map<string, string>;
}

/** The links of a Random groups item to condition sets (null: it links none). */
export function conditionLinks(item: unknown): ConditionLinks | null {
  const it = item as { type?: unknown; name?: unknown; variable?: { type?: unknown; options?: unknown } } | null;
  if (it?.type !== "experiment" || typeof it.name !== "string" || it.variable?.type !== "experiment") return null;
  const options = Array.isArray(it.variable.options) ? (it.variable.options as unknown[]) : [];
  const sets = new Map<string, string>();
  for (const option of options) {
    const o = option as { value?: unknown; units?: unknown } | null;
    if (typeof o?.value === "string" && typeof o.units === "string") sets.set(o.value, o.units);
  }
  return sets.size > 0 ? { name: it.name, sets } : null;
}

/** The Random groups items that link groups to condition sets, in the order of the flow. */
export function designConditionLinks(items: readonly unknown[]): ConditionLinks[] {
  const found: ConditionLinks[] = [];
  forEachItem(items, (it) => {
    const links = conditionLinks(it);
    if (links) found.push(links);
    if (!holdsCoderItems(it)) return "skip";
  });
  return found;
}

/** The condition sets a design links groups to (each once at most, once valid). */
export function linkedConditionSets(items: readonly unknown[]): string[] {
  return [...new Set(designConditionLinks(items).flatMap((l) => [...l.sets.values()]))];
}

/**
 * The URL parameters (by name in the Study entry) that set an experiment's
 * condition (`param`): a link may leave these out, the condition is then drawn.
 */
export function conditionParams(items: readonly unknown[]): Set<string> {
  const params = new Set<string>();
  forEachItem<{ type?: unknown; variable?: { type?: unknown; param?: unknown } }>(items, (it) => {
    if (it.type === "experiment" && it.variable?.type === "experiment" && typeof it.variable.param === "string")
      params.add(it.variable.param);
  });
  return params;
}

/**
 * Per loop (by key, as `unitLoops`), the Random groups items with links to
 * condition sets that come before it (in the order of the flow): what
 * selects its units. None: the condition sets don't narrow its units.
 */
export function loopConditionLinks(items: readonly unknown[]): Map<string, ConditionLinks[]> {
  const before: ConditionLinks[] = [];
  const out = new Map<string, ConditionLinks[]>();
  forEachItem<{ type?: unknown; id?: unknown }>(items, (it) => {
    if (it.type === "unit_loop") out.set(loopKey(it), [...before]);
    const links = conditionLinks(it);
    if (links && !before.some((l) => l.name === links.name)) before.push(links);
    if (!holdsCoderItems(it)) return "skip";
  });
  return out;
}

/**
 * The condition sets a coder is linked to by their groups (`values`: the
 * Random groups' name -> the coder's group).
 */
export function linkedSets(links: readonly ConditionLinks[], values: (name: string) => string | undefined): string[] {
  return links.flatMap((l) => {
    const value = values(l.name);
    const set = value === undefined ? undefined : l.sets.get(value);
    return set === undefined ? [] : [set];
  });
}

/**
 * Random groups' options with a group for each condition set not linked
 * yet ("Add groups from the condition sets"): a group of the set's name
 * without a link gets it, else a new group of that name is added.
 * `taken`: the sets linked anywhere in the design (`linkedConditionSets`).
 */
export function withConditionSetGroups(
  options: readonly ExperimentOption[],
  sets: readonly string[],
  taken: readonly string[] = [],
): ExperimentOption[] {
  const free = sets.filter((s) => !taken.includes(s) && !options.some((o) => o.units === s));
  const linked = options.map((o) => (o.units === undefined && free.includes(o.value) ? { ...o, units: o.value } : o));
  const added = free.filter((s) => !linked.some((o) => o.units === s)).map((s) => ({ value: s, units: s }));
  return [...linked, ...added];
}
