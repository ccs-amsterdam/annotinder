import { useMemo, useRef, useState, type MouseEvent } from "react";
import { useFlip } from "../../hooks/useFlip";
import { AlertCircle, ArrowDown, ArrowUp, Flag, Trash2 } from "lucide-react";
import { sessionItem, type DesignIssue, type DesignItem, type TopLevelItem } from "@annotinder/contracts";
import {
  canMoveAllTo,
  dropInto,
  dropPosition,
  isInSelection,
  levelMoves,
  moveChanges,
  topmostSelected,
  type TreePosition,
} from "../../design/itemEdit";
import { flattenTree, isBlock, isElse, issueIsAbout } from "../../codebook/tree";
import type { StudyUnits } from "../../design/unitKinds";
import { DesignTreeProvider, useDesignTree, type DesignTreeState } from "./designTree/context";
import { MainLine } from "./designTree/TreeList";
import { Knot, TreeRow } from "./designTree/TreeRow";
import { ITEM_TYPES } from "./designTree/itemTypes";
import { AddItemMenu } from "./designTree/AddItemMenu";
import { MENU_GROUPS, useStartMenuEntries } from "./designTree/rowMenuEntries";
import { kindBrief } from "../../admin/studyKind";
import { useStudyWho } from "./session/studyWho";
import { useSessionTab } from "./session/sessionTab";
import { useBlockFolds } from "./designTree/useBlockFolds";
import { getItemKey, insertableTypesAt, STUDY_END_KEY, type ItemType } from "./designTree/utils";
import type { ListAction } from "../lists/listAction";
import { useDragMove } from "../lists/moving";
import { RowMenu } from "../lists/RowMenu";
import { SelectionBar } from "../lists/SelectionBar";
import { useRowMenu } from "../lists/useRowMenu";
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
 * - An item's menu (its ⋯, a right-click, Shift+F10): Move up and Move
 *   down at its own level; New block (a block's) or New item, above, below
 *   or inside it, each a submenu of the types that fit there
 *   (`rowMenuEntries.ts`); Delete…. Its drag handle drops it in another
 *   item's place, or inside a container (onto a block, an "otherwise" row
 *   or the lower half of a branch's row: at its end, the row marked;
 *   `dropPosition`). An item moves within its block or into another block
 *   of the same kind; blocks move whole (`canMoveItemTo`).
 * - The Start row: "Create block" (at the end), and its menu New block at
 *   the start or the end.
 * - Selecting items, without checkboxes (`useSelection`'s `byClick`):
 *   Ctrl- or Cmd-click adds one, Shift-click a range, Space on a focused
 *   row; a selected row is marked, a container brings its children. A plain
 *   click on an item, a click on the tree's empty space and Esc end it.
 *   Delete… in the bar above the tree for all of them.
 *
 * Components (in ./designTree):
 * - TreeList        the main line, a block's card, a branch's list of items
 * - TreeItemRow     an item row: item, drag handle, menu; a block's folds
 * - rowMenuEntries  what a row's menu (and the Start row's) offers
 * - TreeRow         shared fixed-height row layout: the lines (rails), insertion line
 * - itemTypes       how each item type looks (classes to tune)
 * - AddItemMenu     the "Create block" button: the block's type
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
  const selection = useSelection(keys, { byClick: true });
  const folds = useBlockFolds(items, studyId, selected);
  const [addPreview, setPreview] = useState<TreePosition[]>([]);
  // Moved items glide to their new place
  const list = useRef<HTMLDivElement>(null);
  useFlip(list);

  // Selected items not inside another selected one
  const ticked = topmostSelected(items, new Set(selection.selected));
  const canMove = (sources: string[], position: TreePosition) =>
    canMoveAllTo(items, sources, position) && moveChanges(items, sources, position);
  const drag = useDragMove<string>(
    DRAG_TYPE,
    (from, onto, half) => onMove([from], dropPosition(items, from, onto, half)),
    (from, onto, half) => canMove([from], dropPosition(items, from, onto, half)),
  );

  const actions = (key: string): ListAction[] => {
    const { up, down } = levelMoves(items, key);
    const group = MENU_GROUPS.move;
    return [
      { group, inline: true, label: "Move up", icon: ArrowUp, disabled: !up, onSelect: () => up && onMove([key], up) },
      {
        group,
        inline: true,
        label: "Move down",
        icon: ArrowDown,
        disabled: !down,
        onSelect: () => down && onMove([key], down),
      },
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

    addElse: onAddElse,
    addAt: (position, type) => {
      setPreview([]);
      onAdd(position, type);
    },

    // While dragging: where the item would go
    preview: drag.dragging && drag.over ? [dropPosition(items, drag.dragging, drag.over, drag.half)] : addPreview,
    dropInto: drag.dragging && drag.over ? dropInto(items, drag.dragging, drag.over, drag.half) : null,
    setPreview,

    folds,
    units,

    isChanged: (item) => changed?.has(getItemKey(item)) ?? false,
    getIssue: (item) => validationIssues.find((issue) => issueIsAbout(items, issue, item))?.message ?? null,
  };

  return (
    <DesignTreeProvider value={state}>
      {/* The bar always takes its room, so the tree doesn't move when a selection begins or ends */}
      {!readOnly && (
        <div className="sticky top-0 z-30 bg-card px-1 pb-1 text-muted-foreground">
          <SelectionBar count={ticked.length} actions={selectedActions} onClear={selection.clear} />
        </div>
      )}
      {/* A click on the tree's empty space (not on a row) ends a selection */}
      <div
        ref={list}
        {...(readOnly ? {} : drag.listProps)}
        className="flex flex-col px-1.5 pt-1 pb-3"
        onClick={(e) => clearOnEmptySpace(e, selection.clear)}
      >
        <StartRow items={items} selected={selected} onSelect={onSelect} />
        {!items.some(isBlock) && !readOnly && (
          <p className="px-3 py-2 text-sm text-muted-foreground">
            No blocks yet. A coder block asks survey questions and assigns coders to groups; a unit block asks questions
            about each unit.
          </p>
        )}
        <MainLine items={items} />
        <StudyEndRow items={items} selected={selected === STUDY_END_KEY} onSelect={() => onSelect(STUDY_END_KEY)} />
      </div>
    </DesignTreeProvider>
  );
}

/** A click on the tree that is not on a row, a button or a menu: clears the selection. */
function clearOnEmptySpace(e: MouseEvent, clear: () => void) {
  const target = e.target as HTMLElement;
  if (!e.currentTarget.contains(target) || target.closest("[data-drag-row], button, a, input, [role=menu]")) return;
  clear();
}

/**
 * The top of the main line, where coders come in: the Study entry (the
 * values a link carries; the buttons above the tree open its other parts).
 * Opens it on those values. On the right "Create block" (after the last
 * block); its menu adds a block at the start or the end.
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
  const who = useStudyWho();
  const entries = useStartMenuEntries(items);
  const { rowProps, menu } = useRowMenu();
  const session = sessionItem(items);
  if (!session) return null;
  const key = getItemKey(session as DesignItem);
  const { icon, color, knotClass, nameClass } = ITEM_TYPES.session;
  const issue = tree.getIssue(session as DesignItem);
  const editable = !tree.readOnly;
  const atEnd: TreePosition = { into: null };
  const actions = editable && (
    <>
      <AddItemMenu
        label="Create block"
        align="right"
        className="pr-0.5 font-medium"
        options={[
          { position: atEnd, label: "New block, at the end", types: insertableTypesAt(items, atEnd), inLoop: false },
        ]}
        onAdd={tree.addAt}
        onPreview={tree.setPreview}
      />
      <RowMenu
        label="Actions for Start"
        actions={entries}
        className="size-[22px] text-muted-foreground"
        {...menu}
        onOpenChange={(open) => {
          menu.onOpenChange(open);
          if (!open) tree.setPreview([]);
        }}
      />
    </>
  );
  return (
    <TreeRow
      {...(editable ? rowProps : {})}
      rails={["root"]}
      knot={<Knot icon={icon} className={cn("h-5 w-5", knotClass)} iconClass={color} />}
      actions={actions}
      className="focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
    >
      <button
        type="button"
        title="Where coders come in: who they are (Settings) and the values a link carries. Open to edit"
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
        {who && (
          <span className="truncate px-1 text-[11px] text-muted-foreground">
            {kindBrief(who.kind, who.participantParam)}
          </span>
        )}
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
