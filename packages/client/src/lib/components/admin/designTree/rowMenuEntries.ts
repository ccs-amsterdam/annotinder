import { ArrowDownToLine, ArrowUpToLine, ListIndentIncrease, Split, type LucideIcon } from "lucide-react";
import type { TopLevelItem } from "@annotinder/contracts";
import { positionInLoop, type TreePosition } from "../../../design/itemEdit";
import { childrenOf, isBlock, isElse } from "../../../codebook/tree";
import type { ListAction, ListSubmenu, MenuEntry } from "../../lists/listAction";
import { useDesignTree, type DesignTreeState } from "./context";
import { ITEM_TYPES, itemTypeText } from "./itemTypes";
import { getItemKey, insertableTypesAt, type ItemType, type TreeNode } from "./utils";

/** The groups of a row's menu. */
export const MENU_GROUPS = { move: "Move", block: "New block", item: "New item" } as const;

/**
 * A row's menu (docs/client.md, "Lists"; the design tree): Move (up and
 * down, on one line), then where to add, New item before New block (each
 * place a submenu of the types that fit there, its insertion line shown
 * while it is open), then Delete:
 *
 * - a block: New block above or below it, New item inside (at its end);
 * - a branch: New item above it or inside (after its own items), and
 *   Otherwise while it has no else items;
 * - its "otherwise" row: New item inside (at the end of the else items);
 * - any other item: New item above or below it.
 */
export function useRowMenuEntries(item: TreeNode): MenuEntry[] {
  const tree = useDesignTree();
  if (tree.readOnly) return [];
  const key = getItemKey(item);
  const at = (group: string, label: string, icon: LucideIcon, position: TreePosition) =>
    addSubmenu(tree, { group, label, icon, position });
  const { block, item: newItem } = MENU_GROUPS;

  if (isElse(item)) return keep([at(newItem, "Inside", ListIndentIncrease, { into: key })]);

  const [moves, rest] = splitMoves(tree.actions(key));
  if (isBlock(item)) {
    return keep([
      ...moves,
      at(newItem, "Inside", ListIndentIncrease, { into: key }),
      at(block, "Above", ArrowUpToLine, { before: key }),
      at(block, "Below", ArrowDownToLine, { after: key }),
      ...rest,
    ]);
  }
  const above = at(newItem, "Above", ArrowUpToLine, { before: key });
  if (item.type === "branch") {
    const children = childrenOf(item) ?? [];
    const otherwise = children.find(isElse);
    const inside = otherwise ? { before: getItemKey(otherwise) } : { into: key };
    const hasElseItems = (childrenOf(otherwise) ?? []).length > 0;
    return keep([
      ...moves,
      above,
      at(newItem, "Inside", ListIndentIncrease, inside),
      !hasElseItems && otherwiseSubmenu(tree, key),
      ...rest,
    ]);
  }
  return keep([...moves, above, at(newItem, "Below", ArrowDownToLine, { after: key }), ...rest]);
}

/** New items at the start or the end of the design's blocks: the Start row's menu. */
export function useStartMenuEntries(items: TopLevelItem[]): MenuEntry[] {
  const tree = useDesignTree();
  if (tree.readOnly) return [];
  const first = items.find(isBlock);
  return keep([
    addSubmenu(tree, {
      group: MENU_GROUPS.block,
      label: "At the start",
      icon: ArrowUpToLine,
      position: first ? { before: getItemKey(first) } : { into: null },
    }),
    addSubmenu(tree, {
      group: MENU_GROUPS.block,
      label: "At the end",
      icon: ArrowDownToLine,
      position: { into: null },
    }),
  ]);
}

const keep = (entries: (MenuEntry | null | false)[]): MenuEntry[] => entries.filter((e): e is MenuEntry => !!e);

/** The item's own actions: those in the Move group, and the rest (Delete). */
function splitMoves(actions: MenuEntry[]): [MenuEntry[], MenuEntry[]] {
  return [actions.filter((a) => a.group === MENU_GROUPS.move), actions.filter((a) => a.group !== MENU_GROUPS.move)];
}

/** A place to add at, as a submenu of the item types that fit there; null: none fits. */
function addSubmenu(
  tree: DesignTreeState,
  { group, label, icon, position }: { group: string; label: string; icon: LucideIcon; position: TreePosition },
): ListSubmenu | null {
  const types = insertableTypesAt(tree.items, position);
  if (types.length === 0) return null;
  const inLoop = positionInLoop(tree.items, position);
  return {
    group,
    label,
    icon,
    items: types.map((type) => typeAction(type, inLoop, () => tree.addAt(position, type))),
    onOpenChange: (open) => tree.setPreview(open ? [position] : []),
  };
}

/** A branch's else items begin, with a first item of the type picked. */
function otherwiseSubmenu(tree: DesignTreeState, branchKey: string): ListSubmenu | null {
  const position = { into: branchKey };
  const types = insertableTypesAt(tree.items, position);
  if (types.length === 0) return null;
  const inLoop = positionInLoop(tree.items, position);
  return {
    group: MENU_GROUPS.item,
    label: "Otherwise",
    icon: Split,
    items: types.map((type) =>
      typeAction(type, inLoop, () => {
        tree.setPreview([]);
        tree.addElse(branchKey, type);
      }),
    ),
  };
}

function typeAction(type: ItemType, inLoop: boolean, onSelect: () => void): ListAction {
  const { label, description } = itemTypeText(type, inLoop);
  return { label, description, icon: ITEM_TYPES[type].icon, onSelect };
}
