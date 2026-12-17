import type { LucideIcon } from "lucide-react";

// The actions of a list (docs/client.md, "Lists"): the same in a row's menu
// (`RowMenu`) and in the bar above the list for the selected items
// (`SelectionBar`).

interface MenuEntryBase {
  /** What it does, e.g. "Block…" (an ellipsis: a dialog asks first). */
  label: string;
  icon?: LucideIcon;
  disabled?: boolean;
  /**
   * In a row's menu: the heading of the group it is in (e.g. "Move"). The
   * entries of a group follow each other; a new group starts after a line.
   */
  group?: string;
}

/** An action on one item, or on the selected items. */
export interface ListAction extends MenuEntryBase {
  onSelect: () => void;
  /** Shown in red: it deletes, or can't be undone. */
  destructive?: boolean;
  /** A line below the label (in a submenu: what the new item is). */
  description?: string;
  /**
   * In a row's menu: an icon button on one line with the other inline
   * actions of its group, after the group's name (e.g. Move ↑ ↓); its label
   * is its tooltip and accessible name.
   */
  inline?: boolean;
}

/** In a row's menu only: an entry that opens a submenu of actions (e.g. New item › Below › its types). */
export interface ListSubmenu extends MenuEntryBase {
  items: readonly ListAction[];
  /** The submenu opens or closes (e.g. to show where its items would go). */
  onOpenChange?: (open: boolean) => void;
}

/** An entry of a row's menu: an action, or a submenu of them. */
export type MenuEntry = ListAction | ListSubmenu;

export const isSubmenu = (entry: MenuEntry): entry is ListSubmenu => "items" in entry;

/** The actions that apply: a list may name an action only where it applies (`cond && action`). */
export const listActions = <T extends MenuEntry = ListAction>(
  actions: readonly (T | false | null | undefined)[],
): T[] => actions.filter((a): a is T => !!a);
