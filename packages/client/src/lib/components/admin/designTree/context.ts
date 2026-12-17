import { createContext, useContext } from "react";
import type { DesignItem, TopLevelItem } from "@annotinder/contracts";
import type { TreePosition } from "../../../design/itemEdit";
import type { MenuEntry } from "../../lists/listAction";
import type { useDragMove } from "../../lists/moving";
import type { Selection } from "../../lists/useSelection";
import type { StudyUnits } from "../../../design/unitKinds";
import type { BlockFolds } from "./useBlockFolds";
import type { ItemType } from "./utils";

/**
 * Everything the tree rows need, shared via context so the recursive
 * components don't have to drill a dozen props through every level.
 */
export interface DesignTreeState {
  items: TopLevelItem[];
  /** The item open in the editor. */
  selected: string | null;
  /** A frozen design version: no add, move or delete actions. */
  readOnly: boolean;
  select: (key: string) => void;

  /** The selected items (docs/client.md, "Lists"): a selected container brings its children. */
  selection: Selection;
  /** Whether the item is selected itself or is inside a selected item. */
  isChecked: (key: string) => boolean;
  /** An item's own actions in its menu: Move up and down, Delete (the row adds its New block / New item). */
  actions: (key: string) => MenuEntry[];
  /** Dragging an item onto another's place. */
  drag: ReturnType<typeof useDragMove<string>>;
  /** While dragging: the container the item would drop into (its row is marked), else null. */
  dropInto: string | null;

  addAt: (position: TreePosition, type: ItemType) => void;
  /** A branch's else items begin (with a first question). */
  addElse: (branchKey: string, type: ItemType) => void;

  /** The positions an add button or menu points at (insertion lines). */
  preview: TreePosition[];
  setPreview: (positions: TreePosition[]) => void;

  /** Which blocks are open (the others show their summary). */
  folds: BlockFolds;
  /** The study's units, for a unit block's summary (absent: not known). */
  units?: StudyUnits;

  getIssue: (item: DesignItem) => string | null;
  /** Whether the item has unsaved changes. */
  isChanged: (item: DesignItem) => boolean;
}

const DesignTreeContext = createContext<DesignTreeState | null>(null);

export const DesignTreeProvider = DesignTreeContext.Provider;

/** Whether the tree around a row can be edited (false outside a tree): its rows then hold room for a drag handle on the left. */
export function useTreeEditable(): boolean {
  const state = useContext(DesignTreeContext);
  return !!state && !state.readOnly;
}

export function useDesignTree(): DesignTreeState {
  const state = useContext(DesignTreeContext);
  if (!state) throw new Error("useDesignTree must be used inside <DesignTreeProvider>");
  return state;
}

/** Whether two positions are the same place. */
export function samePosition(a: TreePosition, b: TreePosition): boolean {
  if ("into" in a) return "into" in b && a.into === b.into;
  if ("before" in a) return "before" in b && a.before === b.before;
  return "after" in b && a.after === b.after;
}
