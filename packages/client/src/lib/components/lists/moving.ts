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
 * Dragging items of one list onto each other's place. `type`: the list's
 * own drag data type, so a drag from elsewhere is not taken for a move.
 * `handleProps` go on the handle, `targetProps` on each row; `over`: the
 * row a drag is over, to mark it.
 */
export function useDragMove(type: string, onMove: (from: number, to: number) => void) {
  const [over, setOver] = useState<number | null>(null);
  const ours = (e: DragEvent) => e.dataTransfer.types.includes(type);
  return {
    over,
    handleProps: (index: number) => ({
      draggable: true,
      onDragStart: (e: DragEvent<HTMLElement>) => {
        e.dataTransfer.setData(type, String(index));
        e.dataTransfer.effectAllowed = "move";
        const row = e.currentTarget.closest("tr, li");
        if (row) e.dataTransfer.setDragImage(row, 0, 0);
      },
      onDragEnd: () => setOver(null),
    }),
    targetProps: (index: number) => ({
      onDragOver: (e: DragEvent) => {
        if (!ours(e)) return;
        e.preventDefault();
        setOver(index);
      },
      onDragLeave: () => setOver((o) => (o === index ? null : o)),
      onDrop: (e: DragEvent) => {
        if (!ours(e)) return;
        e.preventDefault();
        setOver(null);
        const from = Number(e.dataTransfer.getData(type));
        if (Number.isInteger(from) && from !== index) onMove(from, index);
      },
    }),
  };
}
