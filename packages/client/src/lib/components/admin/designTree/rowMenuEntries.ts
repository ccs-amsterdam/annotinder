import { ArrowUp } from "lucide-react";
import { positionInLoop, type TreePosition } from "../../../design/itemEdit";
import { childrenOf, isBlock, isElse } from "../../../codebook/tree";
import type { ListAction, MenuEntry } from "../../lists/listAction";
import { useDesignTree, type DesignTreeState } from "./context";
import { ITEM_TYPES, itemTypeText } from "./itemTypes";
import { getItemKey, insertableTypesAt, type TreeNode } from "./utils";

/** The groups of a row's menu; `above`: the name of each added type's button that adds it above instead. */
export const MENU_GROUPS = {
  move: "Move",
  inside: "Add inside",
  add: "Add below",
  block: "New block below",
  above: "Insert above",
} as const;

/**
 * A row's menu (docs/client.md, "Lists"; the design tree): Move (up and
 * down, on one line); what to add, the types that fit right there (the
 * insertion line shown while one is highlighted): Add inside an item that
 * holds items (at its end; a branch's before its otherwise part), and next
 * to it Add below, each type with a button (↑) that adds it above instead
 * (Insert above, at the heading's end); on a block New block below, apart
 * (a line between); then Delete:
 *
 * - a block: Add inside; New block below;
 * - a branch: Add inside; Add below;
 * - its "otherwise" row: Add inside;
 * - any other item: Add below.
 *
 * A branch's otherwise part is begun in its form (Otherwise).
 */
export function useRowMenuEntries(item: TreeNode): MenuEntry[] {
  const tree = useDesignTree();
  if (tree.readOnly) return [];
  const key = getItemKey(item);
  const inside = (position: TreePosition) => typeEntries(tree, MENU_GROUPS.inside, position);
  const next = (group: string) => {
    const above = new Map(typeEntries(tree, MENU_GROUPS.above, { before: key }).map((a) => [a.label, a]));
    return typeEntries(tree, group, { after: key }).map((action) => {
      const alt = above.get(action.label);
      return alt ? { ...action, alt: { ...alt, label: `${alt.label} above`, icon: ArrowUp } } : action;
    });
  };

  if (isElse(item)) return inside({ into: key });

  const [moves, rest] = splitMoves(tree.actions(key));
  if (isBlock(item)) return [...moves, ...inside({ into: key }), ...next(MENU_GROUPS.block), ...rest];
  if (item.type === "branch") {
    const otherwise = (childrenOf(item) ?? []).find(isElse);
    const end = otherwise ? { before: getItemKey(otherwise) } : { into: key };
    return [...moves, ...inside(end), ...next(MENU_GROUPS.add), ...rest];
  }
  return [...moves, ...next(MENU_GROUPS.add), ...rest];
}

/** The Start row's menu: Add inside, the kinds of block (after the last block). */
export function useStartMenuEntries(): MenuEntry[] {
  const tree = useDesignTree();
  if (tree.readOnly) return [];
  return typeEntries(tree, MENU_GROUPS.inside, { into: null });
}

/** The item's own actions: those in the Move group, and the rest (Delete). */
function splitMoves(actions: MenuEntry[]): [MenuEntry[], MenuEntry[]] {
  return [actions.filter((a) => a.group === MENU_GROUPS.move), actions.filter((a) => a.group !== MENU_GROUPS.move)];
}

/** The types that fit at a position, each adding one there; the insertion line while one is highlighted. */
function typeEntries(tree: DesignTreeState, group: string, position: TreePosition): ListAction[] {
  const inLoop = positionInLoop(tree.items, position);
  return insertableTypesAt(tree.items, position).map((type) => {
    const { label } = itemTypeText(type, inLoop);
    return {
      group,
      label,
      icon: ITEM_TYPES[type].icon,
      onSelect: () => {
        tree.setPreview([]);
        tree.addAt(position, type);
      },
      onHighlight: (on) => tree.setPreview(on ? [position] : []),
    };
  });
}
