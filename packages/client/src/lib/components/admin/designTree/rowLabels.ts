import type { Condition, UnitLoopItem } from "@annotinder/contracts";
import { itemTitle } from "../../../codebook/conditions";
import type { TreeNode } from "./utils";

/**
 * A unit block in the tree: its label, else just "Unit block" (its summary
 * shows next to it). Messages and exports, where loops must be told apart
 * without the tree, use the loop's id then (contracts `loopTitle`).
 */
function treeLoopTitle(loop: UnitLoopItem): string {
  return loop.label?.trim() || "Unit block";
}

/** A branch's or block's condition, if it has one yet. */
export function itemCondition(item: TreeNode): Condition | undefined {
  if (item.type !== "branch" && item.type !== "unit_loop" && item.type !== "coder_block") return undefined;
  return item.condition?.script.trim() ? item.condition : undefined;
}

/**
 * An item's name in its row; null: it has none to show. Branches have no
 * name: their label, else "Only for some coders" while there is no condition
 * either (the condition shows next to it). A layout without a label is "How the unit looks".
 */
export function itemLabelText(item: TreeNode): string | null {
  if (item.type === "branch") return item.label?.trim() || (itemCondition(item) ? null : "Only for some coders");
  if (item.type === "unit_loop") return treeLoopTitle(item);
  if (item.type === "layout") return item.label?.trim() || "How the unit looks";
  return itemTitle(item) || null;
}

/** How an item is called in menus: its title, a condition by its condition, a loop by its label. */
export function rowTitle(item: TreeNode): string {
  if (item.type === "unit_loop") return treeLoopTitle(item);
  return itemTitle(item) || "(unnamed)";
}
