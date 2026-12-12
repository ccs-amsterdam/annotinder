import { GripVertical } from "lucide-react";
import type { useDragMove } from "./moving";

/**
 * The handle a row is dragged by, with a mouse (on a touch screen it is
 * left out: the menu's Move up and Move down move items there, and with the
 * keyboard).
 */
export function DragHandle(props: ReturnType<ReturnType<typeof useDragMove>["handleProps"]>) {
  return (
    <span
      {...props}
      title="Drag to move"
      aria-hidden="true"
      className="inline-flex cursor-grab text-muted-foreground hover:text-foreground active:cursor-grabbing pointer-coarse:hidden"
    >
      <GripVertical className="h-4 w-4" />
    </span>
  );
}
