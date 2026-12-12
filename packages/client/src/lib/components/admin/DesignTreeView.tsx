import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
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
import { flattenTree, isElse, issueIsAbout } from "../../codebook/tree";
import { Button } from "@/components/ui/button";
import { DesignTreeProvider, useDesignTree, type DesignTreeState } from "./designTree/context";
import { MainLine } from "./designTree/TreeList";
import { Knot, Rails, TreeRow } from "./designTree/TreeRow";
import { ITEM_TYPES } from "./designTree/itemTypes";
import { joinBrief } from "../../admin/join";
import { useStudyJoin } from "./session/studyJoin";
import { useSessionTab } from "./session/sessionTab";
import { AddItemMenu } from "./designTree/AddItemMenu";
import { getItemKey, insertableTypesAt, STUDY_END_KEY, type ItemType } from "./designTree/utils";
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
  /** Deletes items (asking first); returns whether they were deleted. */
  onDelete: (keys: string[]) => Promise<boolean>;
  onMove: (keys: string[], position: TreePosition) => void;
  validationIssues?: DesignIssue[];
  /** Keys of items with unsaved changes (marked in the tree). */
  changed?: ReadonlySet<string>;
  /** A frozen design version: items can be selected, but not added, moved or deleted. */
  readOnly?: boolean;
}

/** The drag data type of the tree's items (docs/client.md, "Lists"). */
const DRAG_TYPE = "application/x-annotinder-item";

/**
 * Hierarchical view of the design items, a list as docs/client.md,
 * "Lists", describes.
 *
 * - Adding: each row has a + (on hover) that adds below it. Where "below"
 *   is ambiguous (the last item of a loop: inside or after the loop; an
 *   empty loop or branch: inside or after it) its menu asks where first.
 * - An item's menu (its ⋯, a right-click, Shift+F10): Move up and Move
 *   down at its own level, Move… and Delete…. Its drag handle drops it in
 *   another item's place.
 * - Selecting items (a container brings its children): Move… and Delete…
 *   in the bar above the tree for all of them.
 * - Move… : each row's + becomes "move below this item" (asking where if
 *   ambiguous, like adding), on rows where all moved items may go; nothing
 *   else in the tree changes.
 *
 * The tree is drawn as one: a main line from the Start row (the Study
 * entry) to the "At the end" row, the items hanging off it on twigs, a
 * branch's items forking off once more, a unit loop a card on the line.
 *
 * Components (in ./designTree):
 * - TreeList     the main line, a branch's list of items, a loop's card
 * - TreeItemRow  an item row: item, checkbox, drag handle, +, menu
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
}: DesignTreeViewProps) {
  const keys = useMemo(
    () =>
      flattenTree(items)
        .filter((item) => item.type !== "session" && !isElse(item))
        .map(getItemKey),
    [items],
  );
  const selection = useSelection(keys);
  // The items being moved: picked in the bar or an item's menu
  const [moving, setMoving] = useState<string[] | null>(null);
  const [addPreview, setPreview] = useState<TreePosition[]>([]);
  // Moved items glide to their new place
  const list = useRef<HTMLDivElement>(null);
  useFlip(list);
  useStopMovingOnEscape(moving !== null, () => setMoving(null));

  // Selected items not inside another selected one; moved items that still exist (undo can remove them)
  const ticked = topmostSelected(items, new Set(selection.selected));
  const moved = moving ? topmostSelected(items, new Set(moving)) : [];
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
      { label: "Move…", icon: Move, onSelect: () => setMoving([key]) },
      { label: "Delete…", icon: Trash2, destructive: true, onSelect: () => void onDelete([key]) },
    ];
  };
  const selectedActions: ListAction[] = [
    { label: "Move…", icon: Move, onSelect: () => setMoving(ticked) },
    { label: "Delete…", icon: Trash2, destructive: true, onSelect: () => void onDelete(ticked) },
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

    isChanged: (item) => changed?.has(getItemKey(item)) ?? false,
    getIssue: (item) => validationIssues.find((issue) => issueIsAbout(items, issue, item))?.message ?? null,
  };

  const end: TreePosition = { into: null };
  // The Study entry (always first) is the Start row, not an item
  const shown = items.filter((item) => item.type !== "session");
  const top: TreePosition | null = shown.length > 0 ? { before: getItemKey(shown[0]) } : null;
  const count = moved.length === 1 ? "1 item" : `${moved.length} items`;

  return (
    <DesignTreeProvider value={state}>
      {/* One bar, always there, so the tree doesn't move: empty; with items selected, their actions; while moving, where to */}
      {!readOnly && (
        <div className="sticky top-0 z-30 flex min-h-9 flex-col justify-center bg-card px-1 pb-1 text-xs text-muted-foreground">
          {moving ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-primary">
                Click <CornerDownLeft className="inline h-3.5 w-3.5" /> on a row to move {count} below it
              </span>
              {top && state.canMoveTo(top) && (
                <Button size="sm" variant="outline" className="h-7" onClick={() => state.moveTo(top)}>
                  Move to the top
                </Button>
              )}
              <Button size="sm" variant="ghost" className="ml-auto h-7" onClick={() => setMoving(null)}>
                Cancel
              </Button>
            </div>
          ) : (
            <SelectionBar count={ticked.length} actions={selectedActions} onClear={selection.clear} />
          )}
        </div>
      )}
      <div ref={list} className="flex flex-col px-1.5 pt-1 pb-3">
        <StartRow
          items={items}
          selected={selected}
          onSelect={onSelect}
          add={
            readOnly ? null : (
              <AddItemMenu
                label="add item"
                // Like every other +: right below it, at the start (the first item of an empty design)
                options={[
                  top
                    ? { position: top, label: "At the start", types: insertableTypesAt(items, top), inLoop: false }
                    : { position: end, label: "The first item", types: insertableTypesAt(items, end), inLoop: false },
                ]}
                onAdd={state.addAt}
                onPreview={setPreview}
              />
            )
          }
        />
        {shown.length === 0 && !readOnly && (
          <div className="flex px-2">
            <Rails rails={["pass"]} />
            <p className="py-2 pl-1 text-sm text-muted-foreground">
              No items yet: add questions about units (coders code units) or survey questions with the + above.
            </p>
          </div>
        )}
        <MainLine items={items} />
        <StudyEndRow items={items} selected={selected === STUDY_END_KEY} onSelect={() => onSelect(STUDY_END_KEY)} />
      </div>
    </DesignTreeProvider>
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
  add,
}: {
  items: TopLevelItem[];
  selected: string | null;
  onSelect: (key: string) => void;
  /** Its "add item +": where items are added from (at the start or the end). */
  add: ReactNode;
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
      actions={add}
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
