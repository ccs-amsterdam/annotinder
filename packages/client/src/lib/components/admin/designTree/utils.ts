import { itemName, type DesignItem, type TopLevelItem } from "@annotinder/contracts";
import { positionInLoop, type TreePosition } from "../../../design/itemEdit";
import { findItem, findParent } from "../../../codebook/tree";

export type TreeNode = DesignItem;
/** A type of item (to add). */
export type ItemType = DesignItem["type"];

/** Stable identifier of an item: the client-side `_key`, falling back to its name. */
export function getItemKey(item: DesignItem): string {
  return (item as { _key?: string })._key || itemName(item) || "";
}

/**
 * Where a position is: in a unit loop, in a coder block or a branch, or at
 * the top level (the blocks).
 */
function placeOf(items: readonly TopLevelItem[], position: TreePosition): "loop" | "branch" | "top" {
  if (positionInLoop(items as TopLevelItem[], position)) return "loop";
  if ("into" in position) return position.into === null ? "top" : "branch";
  const key = "before" in position ? position.before : position.after;
  // Next to a top-level item: at the top level; else inside a branch
  return items.some((i) => getItemKey(i) === key) ? "top" : "branch";
}

/** Whether a position is at the top level, among the blocks (not in one). */
export function isTopLevelPosition(items: readonly TopLevelItem[], position: TreePosition): boolean {
  return placeOf(items, position) === "top";
}

/**
 * Item types that can be created at a position: in a loop its items (a stop
 * item and Random groups directly in the loop only, not in a branch); in a
 * coder block or a branch questions, experiments and nested branches; End
 * here only in a branch (directly in a block it would end every coder's
 * session); at the top level the blocks: coder blocks and unit loops.
 */
export function insertableTypesAt(items: TopLevelItem[], position: TreePosition): ItemType[] {
  const place = placeOf(items, position);
  if (place === "top") return ["coder_block", "unit_loop"];
  // (The Study entry is always there, first: never added)
  const block = directParent(items, position);
  const end = block ? [] : (["end"] as const);
  if (place === "loop")
    return ["question", "layout", "branch", ...end, ...(block === "unit_loop" ? (["stop", "experiment"] as const) : [])];
  return ["question", "experiment", "branch", ...end];
}

/** The kind of block a position is directly in (not in a branch in it), if any. */
function directParent(items: TopLevelItem[], position: TreePosition): "unit_loop" | "coder_block" | null {
  const list = items as DesignItem[];
  const parent =
    "into" in position
      ? position.into === null
        ? undefined
        : findItem(list, position.into)
      : findParent(list, "before" in position ? position.before : position.after);
  return parent?.type === "unit_loop" || parent?.type === "coder_block" ? parent.type : null;
}

/** The key of the "At the end" row: the study's normal end (the Study entry's `end`), not an item. */
export const STUDY_END_KEY = "__study_end";
