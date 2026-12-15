import { CODER_SET } from "../sets.js";
import { extractReferences, templateReferences } from "./references.js";
import { forEachItem } from "./walk.js";

// Who gets which units (docs/architecture.md §6). The coder (`coder_set`)
// holds for every loop of a coder who codes their own units (how the coder
// gets units, added by the server). A crowd's group sets narrow every
// loop's units to the coder's groups (groups.ts); the design reads those
// as `$coder.groups.<set>`.

/** The coder's own units: the session value (`name`) that selects them by `coder_set`, for a coder who codes their own units. */
export const CODER_SHARE = { name: "coder", column: CODER_SET } as const;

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
 * The group sets a design refers to (`$coder.groups.<set>`), by name, in
 * order of first use: anywhere in its items (conditions, texts, layouts).
 * Any text is read as a script and as a template.
 */
export function designGroupSets(items: readonly unknown[]): string[] {
  const names = new Set<string>();
  const visit = (value: unknown): void => {
    if (typeof value === "string") {
      if (!value.includes("$coder")) return;
      // A script or a template: either finds the references
      const refs = [...extractReferences(value).references, ...templateReferences(value).references];
      for (const ref of refs) if (ref.ns === "coder") names.add(ref.path[1]!);
    } else if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === "object") Object.values(value).forEach(visit);
  };
  visit(items);
  return [...names];
}
