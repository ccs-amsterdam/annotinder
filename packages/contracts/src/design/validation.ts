import { TopLevelItemSchema } from "./item.js";
import type { AnyVariableType } from "./variableTypes.js";
import type { Join } from "../join.js";
import { orList } from "./references.js";
import { own } from "../common.js";
import { semanticIssues, type Path, type RawItem } from "./semanticIssues.js";

export { callArgumentProblems } from "./callArguments.js";
export { collectQuestions, semanticIssues } from "./semanticIssues.js";

export interface DesignIssue {
  path: (string | number)[];
  message: string;
  /** A warning doesn't block saving. */
  warning?: boolean;
}

/**
 * Validates a design's items array:
 * 1. Validates each top-level item against the TopLevelItemSchema
 * 2. Enforces unique names across all items in the tree
 * 3. Enforces that span variable references in relations exist in preceding items
 * 4. Enforces structural rules (unit_loop cannot be nested, etc.)
 * 5. Checks every reference (`$var`, `$unit`; snippets put in first) in conditions,
 *    the layout template and question texts:
 *    it must exist, be available at that point (asked before, not in
 *    another loop), and fit the question's type. Agreement rules must refer
 *    to questions inside the loop, span columns must be shown as plain text.
 *
 * In simple conditions (condition.ts) the helper arguments are checked too.
 * Script syntax isn't checked here (no JS engine); the admin editor does that.
 *
 * `join`: how coders join the study (contracts join.ts; null or left out:
 * not chosen yet), for what depends on it: the link's participant id
 * parameter takes a URL key.
 */
export function validateDesignItems(items: unknown[], join?: Join | null): DesignIssue[] {
  return [...schemaIssues(items), ...semanticIssues(items, join ?? null)];
}

/** Zod schema validation of each item. */
function schemaIssues(items: unknown[]): DesignIssue[] {
  const issues: DesignIssue[] = [];
  for (let i = 0; i < items.length; i++) {
    const result = TopLevelItemSchema.safeParse(items[i]);
    if (!result.success) {
      for (const err of flattenUnions(result.error.issues, items[i]))
        issues.push({ path: [i, ...err.path], message: err.message });
    }
  }
  return issues;
}

interface RawIssue {
  code?: string;
  path: PropertyKey[];
  message: string;
  /** Of a union: each member's issues. */
  errors?: RawIssue[][];
  /** Of a value that had to be one of some: those. */
  values?: unknown[];
}

/** The keys that say which member of a union a value is. */
const KIND_KEYS = ["type", "mode"];

/**
 * Item types are a union, so zod reports a bad item as "Invalid input" with
 * the issues of every member. This keeps the member whose `type` matched
 * (the one with the fewest issues if several did), recursively, so the
 * message is about the actual problem. If no member's did, the problem is
 * the type: the message names the types there are. `root` is the value the
 * issues' paths are in.
 */
function flattenUnions(
  issues: readonly RawIssue[],
  root: unknown,
  prefix: (string | number)[] = [],
): { path: (string | number)[]; message: string }[] {
  return issues.flatMap((issue) => {
    const path = [...prefix, ...issue.path.filter((p): p is string | number => typeof p !== "symbol")];
    if (issue.code !== "invalid_union" || !issue.errors?.length) return [{ path, message: issue.message }];
    const kindIssue = (branch: RawIssue[]) =>
      branch.find((e) => e.path.length === 1 && KIND_KEYS.includes(String(e.path[0])));
    const matching = issue.errors.filter((branch) => !kindIssue(branch));
    if (matching.length === 0) return [unknownKind(issue.errors.map(kindIssue), valueAt(root, path), path)];
    const best = matching.reduce((a, b) => (b.length < a.length ? b : a));
    return flattenUnions(best, root, path);
  });
}

/** The issue for a value that is none of a union's kinds: `Unknown type 'x': use a, b or c`. */
function unknownKind(
  kindIssues: (RawIssue | undefined)[],
  value: unknown,
  path: (string | number)[],
): { path: (string | number)[]; message: string } {
  const key = String(kindIssues[0]?.path[0]);
  const kinds = [...new Set(kindIssues.flatMap((e) => e?.values ?? []))].map(String);
  const given = (value as Record<string, unknown> | null)?.[key];
  const what = given === undefined ? `No ${key}` : `Unknown ${key} '${String(given)}'`;
  return { path: [...path, key], message: `${what}: use ${orList(kinds)}` };
}

/** The value at a path in a value (undefined if the path leads nowhere). */
function valueAt(root: unknown, path: readonly (string | number)[]): unknown {
  return path.reduce<unknown>(
    (value, key) =>
      value !== null && typeof value === "object" ? own(value as Record<string, unknown>, String(key)) : undefined,
    root,
  );
}
/**
 * Validation errors only (warnings left out): what keeps a design from
 * being deployed or previewed. `join`: how coders join (`validateDesignItems`).
 */
export function designErrors(items: unknown[], join?: Join | null): DesignIssue[] {
  return validateDesignItems(items, join).filter((i) => !i.warning);
}

/** What deploying asks besides a design without errors: how coders join chosen. */
export const NO_JOIN = "Choose how coders join first, on the Coders page: signed in, or by a link";

/** The errors that keep a design from being deployed: `designErrors`, and how coders join not chosen. */
export function deployErrors(items: unknown[], join: Join | null): DesignIssue[] {
  const errors = designErrors(items, join);
  return join === null ? [...errors, { path: [], message: NO_JOIN }] : errors;
}

/**
 * The questions a reference may use at an item, by the same rules as
 * validation: coder-level questions before it, and in a loop the loop's
 * earlier questions. `at` is the item's path (as in validation issues); for
 * a branch or a coder block (its condition) this excludes its own children, for a unit loop (its units
 * settings and layout) its questions. Used by the admin editor's reference picker.
 */
export function availableQuestions(items: unknown[], at: Path): { name: string; variable: AnyVariableType }[] {
  const result: { name: string; variable: AnyVariableType }[] = [];
  const target = JSON.stringify(at);
  let found = false;
  // Not forEachItem: it stops at the target (which may be a null item) and drops a passed loop's questions
  const walk = (list: unknown, path: Path): void => {
    if (!Array.isArray(list)) return;
    for (let i = 0; i < list.length && !found; i++) {
      const item = list[i] as RawItem | null;
      const itemPath = [...path, i];
      if (JSON.stringify(itemPath) === target) {
        found = true;
        return;
      }
      if (!item || typeof item !== "object") continue;
      if (item.type === "unit_loop") {
        const before = result.length;
        walk(item.children, [...itemPath, "children"]);
        if (found) return;
        result.splice(before);
      } else if (item.type === "branch" || item.type === "coder_block") {
        walk(item.children, [...itemPath, "children"]);
        walk((item as { elseChildren?: unknown }).elseChildren, [...itemPath, "elseChildren"]);
      } else if (item.name && "variable" in item && item.variable) {
        result.push({ name: item.name, variable: item.variable as AnyVariableType });
      }
    }
  };
  walk(items, []);
  return result;
}
