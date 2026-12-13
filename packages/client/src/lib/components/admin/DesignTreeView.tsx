import { useEffect, useMemo, useRef, useState } from "react";
import { useFlip } from "../../hooks/useFlip";
import { AlertCircle, ArrowDown, ArrowUp, CornerDownLeft, Flag, Move, Trash2 } from "lucide-react";
import { sessionItem, type DesignIssue, type DesignItem, type TopLevelItem } from "@annotinder/contracts";
import {
  addPositions,
  canMoveAllTo,
  dropPosition,
  isInSelection,
  levelMoves,
  moveChanges,
  topmostSelected,
  type TreePosition,
} from "../../design/itemEdit";
import { findItem, flattenTree, isElse, issueIsAbout } from "../../codebook/tree";
import type { StudyUnits } from "../../design/unitKinds";
import { Button } from "@/components/ui/button";
import { DesignTreeProvider, useDesignTree, type DesignTreeState } from "./designTree/context";
import { MainLine } from "./designTree/TreeList";
import { Knot, TreeRow } from "./designTree/TreeRow";
import { ITEM_TYPES } from "./designTree/itemTypes";
import { joinBrief } from "../../admin/join";
import { useStudyJoin } from "./session/studyJoin";
import { useSessionTab } from "./session/sessionTab";
import { rowTitle } from "./designTree/rowLabels";
import { useBlockFolds } from "./designTree/useBlockFolds";
import { getItemKey, STUDY_END_KEY, type ItemType } from "./designTree/utils";
import type { ListAction } from "../lists/listAction";
import { useDragMove } from "../lists/moving";
import { SelectionBar } from "../lists/SelectionBar";
import { useSelection } from "../lists/useSelection";
import { cn } from "cn";

interface DesignTreeViewProps {
  items: TopLevelItem[];
  selected: string | null;
  onSelect: (identifier: string) => void;
  onAdd: (position: TreePosition, type: ItemType) => void;
  /** A branch's else items begin (with a first question). */
  onAddElse: (branchKey: string, type: ItemType) => void;
  /** Deletes items (asking first). */
  onDelete: (keys: string[]) => void;
  onMove: (keys: string[], position: TreePosition) => void;
  validationIssues?: DesignIssue[];
  /** Keys of items with unsaved changes (marked in the tree). */
  changed?: ReadonlySet<string>;
  /** A frozen design version: items can be selected, but not added, moved or deleted. */
  readOnly?: boolean;
  /** The study, whose open blocks the tree keeps while the tab is open (absent: not kept). */
  studyId?: number;
  /** The study's units, for the unit blocks' summaries (absent: not known). */
  units?: StudyUnits;
}

/** The drag data type of the tree's items (docs/client.md, "Lists"). */
const DRAG_TYPE = "application/x-annotinder-item";

/**
 * Hierarchical view of the design items, a list as docs/client.md,
 * "Lists", describes. The top level is the blocks (coder blocks and unit
 * blocks), each a card on the main line that folds to one line with its
 * summary; a study opens with them folded (`useBlockFolds`).
 *
 * - Adding: "Add a block" between blocks and at the end; in a block, each
 *   row's + (on hover) adds below it what fits there. Where "below" is
 *   ambiguous (the last item of a branch: inside or after it) its menu
 *   asks where first.
 * - An item's menu (its ⋯, a right-click, Shift+F10): Move up and Move
 *   down at its own level, Move… and Delete…. Its drag handle drops it in
 *   another item's place. An item moves within its block or into another
 *   block of the same kind; blocks move whole (`canMoveItemTo`).
 * - Selecting items (a container brings its children): Delete… in the bar
 *   above the tree for all of them.
 * - Move… : each row's + becomes "move below this item" (asking where if
 *   ambiguous, like adding), on rows where the item may go, and for a
 *   block "Move here" between the blocks; nothing else in the tree changes.
 *
 * Components (in ./designTree):
 * - TreeList     the main line, a block's card, a branch's list of items
 * - AddBlockRow  "Add a block" (or "Move here") between the blocks
 * - TreeItemRow  an item row: item, checkbox, drag handle, +, menu; a block's folds
 * - TreeRow      shared fixed-height row layout: the lines (rails), insertion line
 * - itemTypes    how each item type looks (classes to tune)
 * - AddItemMenu  "+" button: where (if ambiguous), then item type; or where to move
 */
export function DesignTreeView({
  items,
  selected,
  onSelect,
  onAdd,
  onAddElse,
  onDelete,
  onMove,
  validationIssues = [],
  changed,
  readOnly = false,
  studyId,
  units,
}: DesignTreeViewProps) {
  const keys = useMemo(
    () =>
      flattenTree(items)
        .filter((item) => item.type !== "session" && !isElse(item))
        .map(getItemKey),
    [items],
  );
  const selection = useSelection(keys);
  const folds = useBlockFolds(items, studyId, selected);
  // The item being moved (picked in its menu), while it still exists (undo can remove it)
  const [movingKey, setMoving] = useState<string | null>(null);
  const moving = movingKey !== null && findItem(items, movingKey) ? movingKey : null;
  const [addPreview, setPreview] = useState<TreePosition[]>([]);
  // Moved items glide to their new place
  const list = useRef<HTMLDivElement>(null);
  useFlip(list);
  useStopMovingOnEscape(moving !== null, () => setMoving(null));

  // Selected items not inside another selected one
  const ticked = topmostSelected(items, new Set(selection.selected));
  const moved = moving ? [moving] : [];
  const canMove = (sources: string[], position: TreePosition) =>
    canMoveAllTo(items, sources, position) && moveChanges(items, sources, position);
  const drag = useDragMove<string>(
    DRAG_TYPE,
    (from, onto) => onMove([from], dropPosition(items, from, onto)),
    (from, onto) => canMove([from], dropPosition(items, from, onto)),
  );

  const actions = (key: string): ListAction[] => {
    const { up, down } = levelMoves(items, key);
    return [
      { label: "Move up", icon: ArrowUp, disabled: !up, onSelect: () => up && onMove([key], up) },
      { label: "Move down", icon: ArrowDown, disabled: !down, onSelect: () => down && onMove([key], down) },
      { label: "Move…", icon: Move, onSelect: () => setMoving(key) },
      { label: "Delete…", icon: Trash2, destructive: true, onSelect: () => onDelete([key]) },
    ];
  };
  const selectedActions: ListAction[] = [
    { label: "Delete…", icon: Trash2, destructive: true, onSelect: () => onDelete(ticked) },
  ];

  const state: DesignTreeState = {
    items,
    selected,
    readOnly,
    select: onSelect,

    selection,
    isChecked: (key) => isInSelection(items, new Set(selection.selected), key),
    actions,
    drag,

    addPositions: (key) => addPositions(items, key),
    addElse: onAddElse,
    addAt: (position, type) => {
      setPreview([]);
      onAdd(position, type);
    },

    moving: moving !== null,
    isMoving: (key) => moving !== null && isInSelection(items, new Set(moved), key),
    canMoveTo: (position) => canMove(moved, position),
    moveTo: (position) => {
      onMove(moved, position);
      setPreview([]);
      setMoving(null);
    },

    // While dragging: where the item would go
    preview: drag.dragging && drag.over ? [dropPosition(items, drag.dragging, drag.over)] : addPreview,
    setPreview,

    folds,
    units,

    isChanged: (item) => changed?.has(getItemKey(item)) ?? false,
    getIssue: (item) => validationIssues.find((issue) => issueIsAbout(items, issue, item))?.message ?? null,
  };

  const blocks = items.filter((item) => item.type !== "session");

  return (
    <DesignTreeProvider value={state}>
      {/* One bar, always there, so the tree doesn't move: empty; with items selected, their actions; while moving, where to */}
      {!readOnly && (
        <div className="sticky top-0 z-30 flex min-h-9 flex-col justify-center bg-card px-1 pb-1 text-xs text-muted-foreground">
          {moving ? (
            <MovingBar items={items} moving={moving} onCancel={() => setMoving(null)} />
          ) : (
            <SelectionBar count={ticked.length} actions={selectedActions} onClear={selection.clear} />
          )}
        </div>
      )}
      <div ref={list} className="flex flex-col px-1.5 pt-1 pb-3">
        <StartRow items={items} selected={selected} onSelect={onSelect} />
        {blocks.length === 0 && !readOnly && (
          <p className="px-3 py-2 text-sm text-muted-foreground">
            No blocks yet. A coder block asks survey questions and assigns coders to groups; a unit block asks
            questions about each unit.
          </p>
        )}
        <MainLine items={items} />
        <StudyEndRow items={items} selected={selected === STUDY_END_KEY} onSelect={() => onSelect(STUDY_END_KEY)} />
      </div>
    </DesignTreeProvider>
  );
}

/** While an item is moved: where to click, and Cancel. */
function MovingBar({ items, moving, onCancel }: { items: TopLevelItem[]; moving: string; onCancel: () => void }) {
  const item = findItem(items, moving);
  const block = item?.type === "coder_block" || item?.type === "unit_loop";
  const title = item ? `“${rowTitle(item)}”` : "the item";
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-medium text-primary">
        {block ? (
          <>Click Move here between the blocks to move {title}</>
        ) : (
          <>
            Click <CornerDownLeft className="inline h-3.5 w-3.5" /> on a row to move {title} below it
          </>
        )}
      </span>
      <Button size="sm" variant="ghost" className="ml-auto h-7" onClick={onCancel}>
        Cancel
      </Button>
    </div>
  );
}

/** Escape while moving stops moving (before it would clear the selection). */
function useStopMovingOnEscape(moving: boolean, stop: () => void) {
  useEffect(() => {
    if (!moving) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      stop();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  });
}

/**
 * The top of the main line, where coders come in: the Study entry (the
 * values a link carries; the buttons above the tree open its other parts).
 * Opens it on those values.
 */
function StartRow({
  items,
  selected,
  onSelect,
}: {
  items: TopLevelItem[];
  selected: string | null;
  onSelect: (key: string) => void;
}) {
  const tree = useDesignTree();
  const [, setTab] = useSessionTab();
  const join = useStudyJoin();
  const session = sessionItem(items);
  if (!session) return null;
  const key = getItemKey(session as DesignItem);
  const { icon, color, knotClass, nameClass } = ITEM_TYPES.session;
  const issue = tree.getIssue(session as DesignItem);
  return (
    <TreeRow
      rails={["root"]}
      knot={<Knot icon={icon} className={cn("h-5 w-5", knotClass)} iconClass={color} />}
    >
      <button
        type="button"
        title="Where coders come in: how they join (the Coders page) and the values a link carries. Open to edit"
        onClick={() => {
          setTab("urlParams");
          onSelect(key);
        }}
        className={cn(
          "flex min-w-0 flex-1 cursor-pointer items-center gap-1 self-stretch rounded pl-1 text-left",
          selected === key ? "bg-wood/15" : "hover:bg-muted/40",
        )}
      >
        <span className={nameClass}>Start</span>
        {join && <span className="truncate px-1 text-[11px] text-muted-foreground">{joinBrief(join)}</span>}
        {tree.isChanged(session as DesignItem) && (
          <span
            title="Unsaved changes"
            aria-label="Unsaved changes"
            className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"
          />
        )}
        {issue && (
          <span title={issue} className="shrink-0 text-destructive">
            <AlertCircle className="h-3.5 w-3.5" />
          </span>
        )}
      </button>
    </TreeRow>
  );
}

/**
 * The study's normal end (the Study entry's `end`), always the tree's last
 * row, where the main line ends: what coders see when they get through the
 * whole design, and where they are sent. End items in the tree are for
 * ending early.
 */
function StudyEndRow({
  items,
  selected,
  onSelect,
}: {
  items: TopLevelItem[];
  selected: boolean;
  onSelect: () => void;
}) {
  const end = sessionItem(items)?.end;
  const summary = end?.redirectSetting
    ? `then to ${end.redirectSetting}`
    : end?.redirectUrl
      ? "then to a URL"
      : end?.message
        ? "a message"
        : "the default thank-you";
  return (
    <TreeRow rails={["end"]}>
      <button
        type="button"
        onClick={onSelect}
        title="What coders see when they get through the whole design, and where they are sent"
        className={cn(
          "flex min-w-0 flex-1 cursor-pointer items-center gap-1 self-stretch rounded pl-0.5 text-left",
          selected ? "bg-wood/15" : "hover:bg-muted/40",
        )}
      >
        <Flag className="h-4 w-4 shrink-0 text-wood" />
        <span className="shrink-0 px-1 font-medium">At the end</span>
        <span className="truncate text-[11px] text-muted-foreground">· {summary}</span>
      </button>
    </TreeRow>
  );
}
