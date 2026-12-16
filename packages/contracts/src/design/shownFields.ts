import { unitLoops, type UnitLoopItem } from "./item.js";
import { forEachItem } from "./walk.js";
import { PART_SET, type RoleColumn } from "../sets.js";
import { UNIT_BUILTINS, type UnitFieldType } from "../unitFields.js";
import { isMediaKind, type MediaKind } from "../media.js";
import { extractReferences, type Reference } from "./references.js";
import { expandSnippets } from "./snippets.js";
import { loopSnippets } from "./layoutItems.js";
import { allTemplateReferences } from "./templateBlocks.js";

/**
 * Every reference a unit loop makes: in its layout items (each with its
 * snippets), question texts, conditions and end messages (also a
 * check's), and the messages on wrong practice answers. References are always literal (validation refuses `$unit[...]`),
 * so the list is complete. Span questions' fields go to
 * `spanFields`.
 */
function loopReferences(loop: UnitLoopItem, spanFields?: (field: string) => void): Reference[] {
  const refs: Reference[] = [];
  // Texts in the loop may use any of its layouts' snippets
  const snippets = loopSnippets(loop.children);
  const addTemplate = (source: unknown, own: Record<string, string> = snippets) =>
    typeof source === "string" && refs.push(...allTemplateReferences(expandSnippets(source, own).source));
  const addScript = (source: unknown) =>
    typeof source === "string" && refs.push(...extractReferences(source).references);

  // The feedback on a wrong practice answer, and the message when check health runs out
  const practice = loop.units?.practiceAnswers;
  addTemplate(practice?.message);
  for (const q of practice?.questions ?? []) addTemplate(q?.message);
  addTemplate(loop.units?.checkAnswers?.health?.message);

  forEachItem(loop.children, (item) => {
    if (item.type === "branch") {
      addScript(item.condition?.script);
      return;
    }
    if (item.type === "layout") {
      addTemplate(item.template, item.snippets ?? {});
    } else if (item.type === "end") {
      addTemplate(item.message);
    } else if ("variable" in item && item.variable) {
      const variable = item.variable as {
        question?: unknown;
        type?: string;
        fields?: unknown;
      };
      addTemplate(variable.question);
      addTemplate((item as { instruction?: unknown }).instruction);
      // Options from a unit's list field: a reference to it
      const from = (variable as { optionsFrom?: { from?: unknown } }).optionsFrom?.from;
      if (typeof from === "string" && from.startsWith("$unit.")) addScript(from);
      if (spanFields && variable.type === "span" && Array.isArray(variable.fields)) {
        for (const f of variable.fields) if (typeof f === "string") spanFields(f);
      }
    }
    return "skip";
  });
  return refs;
}

/**
 * The unit fields a design shows or uses in the browser (docs/architecture.md
 * §8.4): every `$unit.<field>` in its unit loops, and the columns of span
 * questions. Coders are sent only these fields (practice units also their
 * right answers).
 */
export function shownUnitFields(items: readonly unknown[]): string[] {
  const fields = new Set<string>();
  for (const { loop } of unitLoops(items)) {
    for (const ref of loopReferences(loop, (f) => fields.add(f))) if (ref.ns === "unit") fields.add(ref.path[0]);
  }
  return [...fields];
}

/** The columns with the right answers of a loop's practice and check questions. */
function loopAnswerColumns(loop: UnitLoopItem): string[] {
  const questions = [...(loop.units?.practiceAnswers?.questions ?? []), ...(loop.units?.checkAnswers?.questions ?? [])];
  // A draft may not be valid yet
  return questions.map((q) => q?.answer).filter((answer): answer is string => typeof answer === "string");
}

/** The columns with the right answers of a design's practice and check questions. */
export function rightAnswerColumns(items: readonly unknown[]): string[] {
  return [...new Set(unitLoops(items).flatMap(({ loop }) => loopAnswerColumns(loop)))];
}

/**
 * The unit fields a unit version holds (docs/architecture.md §8.4): those
 * the deployed design uses, `shownUnitFields` and the right-answer columns.
 * A change to any other field makes no new version.
 */
export function usedUnitFields(items: readonly unknown[]): string[] {
  return [...new Set([...shownUnitFields(items), ...rightAnswerColumns(items)])];
}

/** Right-answer columns the design also shows or uses in the browser: sent to coders with every unit. */
export function shownAnswerColumns(items: readonly unknown[]): string[] {
  const shown = new Set(shownUnitFields(items));
  return rightAnswerColumns(items).filter((column) => shown.has(column));
}

/**
 * Per unit loop (by key), the questions its units depend on: every `$var`
 * the loop or its condition refers to that isn't one of its own questions
 * (so a coder-level question). A coder's answers to them are frozen once they coded a unit in
 * the loop (docs/architecture.md §7, "Frozen answers"): changing them would change
 * what those units were coded with.
 */
export function loopDependencies(items: readonly unknown[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const { key, loop } of unitLoops(items)) {
    const own = new Set<string>();
    forEachItem(loop.children, (item) => {
      if (item.type === "branch") return;
      if ("name" in item && typeof item.name === "string") own.add(item.name);
      return "skip";
    });
    // Also what decides whether the coder gets the loop at all: its own condition
    const references = [...extractReferences(loop.condition?.script ?? "").references, ...loopReferences(loop)];
    const names = new Set(references.flatMap((r) => (r.ns === "var" && !own.has(r.path[0]) ? [r.path[0]] : [])));
    out.set(key, [...names]);
  }
  return out;
}

/**
 * How a design uses each unit field (docs/architecture.md §8.4):
 * - `shown`: in a layout, a question or instruction text, an end message,
 *   or selected in by a span question: coders see it;
 * - `sent`: only in conditions the browser evaluates: sent to coders, not
 *   shown (anyone looking behind the scenes can see it);
 * - `server`: right-answer columns of checked questions: never sent
 *   (practice answers come with practice units only).
 * Fields not in the map aren't used. Sets are no fields: the design never
 * reads them.
 */
export type FieldUse = "shown" | "sent" | "server";

export function fieldUsage(items: readonly unknown[]): Map<string, FieldUse> {
  const usage = new Map<string, FieldUse>();
  const rank: Record<FieldUse, number> = { shown: 3, sent: 2, server: 1 };
  const use = (field: string, how: FieldUse) => {
    const now = usage.get(field);
    if (!now || rank[how] > rank[now]) usage.set(field, how);
  };
  for (const { loop } of unitLoops(items)) {
    // A field referred to more often than in the loop's scripts is in a text coders see
    const counts = new Map<string, number>();
    for (const ref of loopReferences(loop, (f) => use(f, "shown")))
      if (ref.ns === "unit") counts.set(ref.path[0], (counts.get(ref.path[0]) ?? 0) + 1);
    for (const [field, n] of counts) use(field, n > scriptCount(loop, field) ? "shown" : "sent");
    for (const column of loopAnswerColumns(loop)) use(column, "server");
  }
  return usage;
}

/**
 * The role columns a design selects units by (docs/architecture.md §6):
 * `part_set` for loops that show a part. (`coder_set` is the
 * distribution's: a set per coder; group sets are the units'.)
 */
export function designSetColumns(items: readonly unknown[]): RoleColumn[] {
  const columns = new Set<RoleColumn>();
  forEachItem<{ type?: unknown; units?: unknown }>(items, (it) => {
    if (it.type === "unit_loop" && typeof (it.units as { part?: unknown } | undefined)?.part === "string")
      columns.add(PART_SET);
  });
  return [...columns];
}

/** How often a loop's scripts (its conditions) refer to `$unit.<field>`. */
function scriptCount(loop: UnitLoopItem, field: string): number {
  let n = 0;
  const count = (script: unknown) => {
    for (const ref of extractReferences(String(script ?? "")).references)
      if (ref.ns === "unit" && ref.path[0] === field) n++;
  };
  forEachItem(loop.children, (item) => {
    if (item.type !== "branch") return "skip";
    count(item.condition?.script);
  });
  return n;
}

/**
 * Unit fields the design uses but doesn't declare (`$unit.id` and
 * `$unit.test_set`, which AnnoTinder provides, aside).
 */
export function undeclaredFields(items: readonly unknown[], declared: readonly { name: string }[]): string[] {
  const names = new Set(declared.map((f) => f.name));
  return [...fieldUsage(items).keys()].filter((f) => !names.has(f) && !UNIT_BUILTINS.includes(f));
}

/** A use of a unit field that needs a type: options from it, a span question selecting in it, a layout showing it as media. */
export type TypedFieldUse = "options" | "span" | MediaKind;

/** A declared field whose type doesn't fit a use the design makes of it. */
export interface FieldTypeMisfit {
  field: string;
  type: UnitFieldType;
  use: TypedFieldUse;
}

/** Whether a field of `type` fits a use: options need a list, spans text, media its kind (or text, a link). */
function fitsUse(type: UnitFieldType, use: TypedFieldUse): boolean {
  if (use === "options") return type === "list";
  if (use === "span") return type === "text";
  return type === use || type === "text";
}

/** The unit fields a design uses in a way that needs a type, with those uses. */
function typedFieldUses(items: readonly unknown[]): Map<string, Set<TypedFieldUse>> {
  const uses = new Map<string, Set<TypedFieldUse>>();
  const add = (field: string, use: TypedFieldUse) => uses.set(field, (uses.get(field) ?? new Set()).add(use));
  for (const { loop } of unitLoops(items)) {
    for (const ref of loopReferences(loop, (f) => add(f, "span")))
      if (ref.ns === "unit" && ref.suffix && isMediaKind(ref.suffix)) add(ref.path[0], ref.suffix);
    forEachItem(loop.children, (item) => {
      const from = (item as { variable?: { optionsFrom?: { from?: unknown } } }).variable?.optionsFrom?.from;
      if (typeof from === "string" && from.startsWith("$unit.")) add(from.slice("$unit.".length), "options");
    });
  }
  return uses;
}

/**
 * Declared unit fields whose type doesn't fit how the design uses them
 * (fields it doesn't declare are `undeclaredFields`).
 */
export function fieldTypeMisfits(
  items: readonly unknown[],
  declared: readonly { name: string; type: UnitFieldType }[],
): FieldTypeMisfit[] {
  const types = new Map(declared.map((f) => [f.name, f.type]));
  return [...typedFieldUses(items)].flatMap(([field, uses]) => {
    const type = types.get(field);
    return type ? [...uses].filter((use) => !fitsUse(type, use)).map((use) => ({ field, type, use })) : [];
  });
}
