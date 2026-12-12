import type { LucideIcon } from "lucide-react";

// The actions of a list (docs/client.md, "Lists"): the same in a row's menu
// (`RowMenu`) and in the bar above the list for the selected items
// (`SelectionBar`).

/** An action on one item, or on the selected items. */
export interface ListAction {
  /** What it does, e.g. "Block…" (an ellipsis: a dialog asks first). */
  label: string;
  icon?: LucideIcon;
  onSelect: () => void;
  disabled?: boolean;
  /** Shown in red: it deletes, or can't be undone. */
  destructive?: boolean;
}

/** The actions that apply: a list may name an action only where it applies (`cond && action`). */
export const listActions = (actions: readonly (ListAction | false | null | undefined)[]): ListAction[] =>
  actions.filter((a): a is ListAction => !!a);
