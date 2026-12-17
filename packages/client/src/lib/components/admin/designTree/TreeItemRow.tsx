import type { KeyboardEvent } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "cn";
import { useDesignTree } from "./context";
import { ItemKnot, ItemLabel } from "./ItemLabel";
import { rowTitle } from "./rowLabels";
import { useRowMenuEntries } from "./rowMenuEntries";
import { TreeRow, type Rail } from "./TreeRow";
import { getItemKey, type TreeNode } from "./utils";
import { isBlock, isElse } from "../../../codebook/tree";
import { DragHandle } from "../../lists/DragHandle";
import { fromRow, inField } from "../../lists/fromRow";
import { RowMenu } from "../../lists/RowMenu";
import { useRowMenu } from "../../lists/useRowMenu";

/**
 * An item row: its lines (`rails`, a column per level), the item (click:
 * open it; with Ctrl, Cmd or Shift: select it), and on the right a drag
 * handle and its menu (docs/client.md, "Lists"), which also adds items
 * around or inside it (`useRowMenuEntries`). A selected row is marked (a
 * bar on its left, tinted), the items inside a selected one lighter. A
 * block's row folds and opens it.
 */
export function TreeItemRow({ item, rails, fold }: { item: TreeNode; rails: Rail[]; fold?: Fold }) {
  if (isElse(item)) return <ElseRow item={item} rails={rails} />;
  return <ItemRow item={item} rails={rails} fold={fold} />;
}

/** A block's row: whether the block is open, and opening or folding it. */
interface Fold {
  open: boolean;
  toggle: () => void;
}

/** A row's menu, which clears the insertion line its submenus show once it closes. */
function useTreeRowMenu(onLongPress?: () => void) {
  const tree = useDesignTree();
  const { rowProps, menu } = useRowMenu({ onLongPress });
  const onOpenChange = (open: boolean) => {
    menu.onOpenChange(open);
    if (!open) tree.setPreview([]);
  };
  return { rowProps, menu: { ...menu, onOpenChange } };
}

/**
 * A branch's else items: their own row, "otherwise", on the branch's line
 * (its items before it, the else items after it), with a menu to add inside
 * (not selected or moved itself).
 */
function ElseRow({ item, rails }: { item: TreeNode; rails: Rail[] }) {
  const tree = useDesignTree();
  const entries = useRowMenuEntries(item);
  const { rowProps, menu } = useTreeRowMenu();
  const editable = !tree.readOnly && entries.length > 0;
  return (
    <TreeRow
      // Items dropped on it go into the else items
      {...(editable ? { ...rowProps, ...tree.drag.targetProps(getItemKey(item)) } : {})}
      rails={rails}
      dimActions
      className={cn(
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        tree.dropInto === getItemKey(item) && DROP_INTO,
      )}
      actions={
        editable && <RowMenu label="Actions for otherwise" actions={entries} className={MENU_BUTTON} {...menu} />
      }
    >
      <span className="pl-0.5 text-xs text-muted-foreground italic">otherwise</span>
    </TreeRow>
  );
}

const MENU_BUTTON = "size-[22px] text-muted-foreground";
/** A container an item being dragged would drop into. */
const DROP_INTO = "bg-primary/10 ring-2 ring-primary/50 ring-inset";

function ItemRow({ item, rails, fold }: { item: TreeNode; rails: Rail[]; fold?: Fold }) {
  const tree = useDesignTree();
  const key = getItemKey(item);
  const entries = useRowMenuEntries(item);
  const { rowProps, menu } = useTreeRowMenu(() => tree.selection.startSelecting(key));
  const editable = !tree.readOnly;
  // A loop's and a layout's knot sits on the line (the loop's own)
  const onLine = rails.at(-1) === "node" || rails.at(-1) === "root";
  const open = tree.selected === key;
  const picked = tree.selection.isSelected(key);
  // Inside a selected item: selected with it
  const withParent = !picked && tree.isChecked(key);
  const actions = editable && (
    <RowMenu label={`Actions for ${rowTitle(item)}`} actions={entries} className={MENU_BUTTON} {...menu} />
  );
  // Space on the focused row adds it to the selection, or takes it out
  const onKeyDown = (e: KeyboardEvent) => {
    rowProps.onKeyDown(e);
    if (e.key !== " " || e.target !== e.currentTarget || !fromRow(e) || inField(e)) return;
    e.preventDefault();
    tree.selection.toggle(key);
  };
  return (
    <TreeRow
      {...(editable ? { ...rowProps, onKeyDown, ...tree.selection.rowProps(key), ...tree.drag.targetProps(key) } : {})}
      data-selected={picked || withParent || undefined}
      rails={rails}
      knot={onLine && <ItemKnot item={item} />}
      actions={actions}
      handle={editable && <DragHandle {...tree.drag.handleProps(key)} block={isBlock(item)} />}
      dimActions
      className={cn(
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        fold && "h-10",
        picked
          ? "bg-primary/12 before:absolute before:inset-y-1 before:left-0 before:w-[3px] before:rounded-full before:bg-primary"
          : withParent
            ? "bg-primary/6"
            : !open && "hover:bg-muted/40",
        tree.drag.dragging === key && "opacity-50",
        tree.dropInto === key && DROP_INTO,
      )}
    >
      {fold && <FoldButton fold={fold} title={rowTitle(item)} />}
      <button
        type="button"
        onClick={(e) => {
          if (tree.selection.selectByClick(key, e)) return;
          // A plain click opens the item, and ends a selection
          tree.selection.clear();
          tree.select(key);
        }}
        className={cn(
          "flex min-w-0 flex-1 cursor-pointer items-center gap-1 self-stretch rounded pl-0.5 text-left",
          open && "bg-wood/15",
        )}
      >
        <ItemLabel
          item={item}
          onLine={onLine}
          selected={open}
          issue={tree.getIssue(item)}
          changed={tree.isChanged(item)}
        />
        {(picked || withParent) && <span className="sr-only">(selected)</span>}
      </button>
    </TreeRow>
  );
}

/** Opens or folds a block (folded, its row shows its summary). */
function FoldButton({ fold, title }: { fold: Fold; title: string }) {
  return (
    <button
      type="button"
      aria-expanded={fold.open}
      aria-label={`${fold.open ? "Fold" : "Open"} ${title}`}
      title={fold.open ? "Fold" : "Open"}
      onClick={fold.toggle}
      className="flex h-[22px] w-4 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:text-foreground"
    >
      <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", fold.open && "rotate-90")} />
    </button>
  );
}
