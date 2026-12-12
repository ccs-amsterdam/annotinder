import { useState, type DragEvent } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import type { ListAction } from "./listAction";

// Moving items of a list where order matters (docs/client.md, "Lists"): a
// drag handle (the browser's own drag and drop, as in the layout designer),
// and Move up / Move down in the row's menu for the keyboard and phones.

/** The items with the one at `from` moved to `to`. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item as T);
  return next;
}

/** Move up and Move down for the item at `index` of `count`, for its menu. */
export function moveActions(index: number, count: number, onMove: (from: number, to: number) => void): ListAction[] {
  return [
    { label: "Move up", icon: ArrowUp, disabled: index === 0, onSelect: () => onMove(index, index - 1) },
    { label: "Move down", icon: ArrowDown, disabled: index >= count - 1, onSelect: () => onMove(index, index + 1) },
  ];
}

/**
 * Dragging items of one list onto each other's place, by id (an index, or
 * a key). `type`: the list's own drag data type, so a drag from elsewhere
 * is not taken for a move. `canMove`: whether the item may go to another's
 * place (default: any). `handleProps` go on the handle, `targetProps` on
 * each row; `dragging` is the item being dragged, `over` the row it is
 * over, to mark them.
 */
export function useDragMove<Id extends string | number>(
  type: string,
  onMove: (from: Id, to: Id) => void,
  canMove: (from: Id, to: Id) => boolean = () => true,
) {
  const [dragging, setDragging] = useState<Id | null>(null);
  const [over, setOver] = useState<Id | null>(null);
  const takes = (e: DragEvent, id: Id) =>
    e.dataTransfer.types.includes(type) && dragging !== null && dragging !== id && canMove(dragging, id);
  const end = () => {
    setDragging(null);
    setOver(null);
  };
  return {
    dragging,
    over,
    handleProps: (id: Id) => ({
      draggable: true,
      onDragStart: (e: DragEvent<HTMLElement>) => {
        e.dataTransfer.setData(type, String(id));
        e.dataTransfer.effectAllowed = "move";
        const row = e.currentTarget.closest("[data-drag-row]");
        if (row) e.dataTransfer.setDragImage(row, 0, 0);
        setDragging(id);
      },
      onDragEnd: end,
    }),
    targetProps: (id: Id) => ({
      "data-drag-row": "",
      onDragOver: (e: DragEvent) => {
        if (!takes(e, id)) return;
        e.preventDefault();
        setOver(id);
      },
      onDragLeave: () => setOver((o) => (o === id ? null : o)),
      onDrop: (e: DragEvent) => {
        const from = dragging;
        if (from === null || !takes(e, id)) return;
        e.preventDefault();
        end();
        onMove(from, id);
      },
    }),
  };
}
