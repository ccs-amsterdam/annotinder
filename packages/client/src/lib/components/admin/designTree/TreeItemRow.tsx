import { ChevronRight, CornerDownLeft } from "lucide-react";
import { cn } from "cn";
import { useDesignTree } from "./context";
import { AddItemMenu, type AddOption } from "./AddItemMenu";
import { ItemKnot, ItemLabel } from "./ItemLabel";
import { moveLabel, rowTitle } from "./rowLabels";
import { TreeRow, type Rail } from "./TreeRow";
import { useRowAddOptions } from "./useRowAddOptions";
import { getItemKey, type TreeNode } from "./utils";
import { isElse } from "../../../codebook/tree";
import { DragHandle } from "../../lists/DragHandle";
import { RowMenu } from "../../lists/RowMenu";
import { SelectBox } from "../../lists/SelectBox";
import { useRowMenu } from "../../lists/useRowMenu";

/**
 * An item row: its lines (`rails`, a column per level), the item (click:
 * open it), a checkbox (to select it, shown on hover or while items are
 * selected), and on the right a drag handle, a + to add an item below it
 * (after it, or for a block or condition at the top of its children) and
 * its menu (docs/client.md, "Lists"). A block's row folds and opens it.
 * While moving, the + becomes "move below this item", at the same place:
 * rows never shift.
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

/** A branch's else items: their own row, "otherwise", with the + to add inside (not selected, moved or ticked itself). */
function ElseRow({ item, rails }: { item: TreeNode; rails: Rail[] }) {
  const tree = useDesignTree();
  const options = useRowAddOptions(item);
  return (
    <TreeRow rails={rails} actions={tree.readOnly ? null : <RowAction options={options} />} dimActions={!tree.moving}>
      <span className="pl-1 text-xs text-muted-foreground italic">otherwise</span>
    </TreeRow>
  );
}

function ItemRow({ item, rails, fold }: { item: TreeNode; rails: Rail[]; fold?: Fold }) {
  const tree = useDesignTree();
  const options = useRowAddOptions(item);
  const key = getItemKey(item);
  const { rowProps, menu } = useRowMenu({ onLongPress: () => tree.selection.startSelecting(key) });
  // A frozen design, and while moving: only the item
  const editable = !tree.readOnly && !tree.moving;
  // A loop's and a layout's knot sits on the line (the loop's own)
  const onLine = rails.at(-1) === "node" || rails.at(-1) === "root";
  const selected = tree.selected === key;
  const actions = tree.readOnly ? null : (
    <>
      {editable && <DragHandle {...tree.drag.handleProps(key)} />}
      <RowAction options={options} />
      {editable && (
        <RowMenu
          label={`Actions for ${rowTitle(item)}`}
          actions={tree.actions(key)}
          className="size-[22px] text-muted-foreground"
          {...menu}
        />
      )}
    </>
  );
  return (
    <TreeRow
      {...(editable ? { ...rowProps, ...tree.selection.rowProps(key), ...tree.drag.targetProps(key) } : {})}
      rails={rails}
      knot={onLine && <ItemKnot item={item} />}
      actions={actions}
      dimActions={!tree.moving}
      className={cn(
        "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
        fold && "h-10",
        !selected && "hover:bg-muted/40",
        tree.isMoving(key) && "ring-1 ring-primary/40",
        tree.drag.dragging === key && "opacity-50",
      )}
    >
      {fold && <FoldButton fold={fold} title={rowTitle(item)} />}
      <button
        type="button"
        onClick={(e) => tree.selection.selectByClick(key, e) || tree.select(key)}
        className={cn(
          "flex min-w-0 flex-1 cursor-pointer items-center gap-1 self-stretch rounded pl-0.5 text-left",
          selected && "bg-wood/15",
        )}
      >
        <ItemLabel
          item={item}
          onLine={onLine}
          selected={selected}
          issue={tree.getIssue(item)}
          changed={tree.isChanged(item)}
        />
      </button>
      {/* Right of the item, by the +: the lines on the left stay the tree's */}
      {!tree.readOnly && <RowCheckbox item={item} />}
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

/** The row's +: add an item below it, or while moving, move the items there. */
function RowAction({ options }: { options: AddOption[] }) {
  const tree = useDesignTree();
  if (!tree.moving) return <AddItemMenu key="add" options={options} onAdd={tree.addAt} onPreview={tree.setPreview} />;
  return (
    <AddItemMenu
      key="move"
      icon={CornerDownLeft}
      title="Move below this item"
      className="text-primary"
      options={options.map((o) => ({ ...o, label: moveLabel(o.label) }))}
      onAdd={() => undefined}
      onPick={tree.moveTo}
      onPreview={tree.setPreview}
    />
  );
}

/** Selects the item; an item inside a selected one is selected with it. */
function RowCheckbox({ item }: { item: TreeNode }) {
  const tree = useDesignTree();
  const key = getItemKey(item);
  const checked = tree.isChecked(key);
  const inChecked = checked && !tree.selection.isSelected(key);
  return (
    <SelectBox
      aria-label={`Select ${rowTitle(item)}`}
      title={inChecked ? "Selected with the item it is in" : "Select"}
      {...tree.selection.checkboxProps(key)}
      checked={checked}
      disabled={inChecked || tree.moving}
      className={cn(
        "ml-1 size-3.5 shrink-0 transition-opacity disabled:cursor-default",
        tree.selection.selected.length === 0 && "opacity-0 group-hover:opacity-60 focus-visible:opacity-100",
      )}
    />
  );
}
