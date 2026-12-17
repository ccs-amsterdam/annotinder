import { Grip, GripVertical } from "lucide-react";
import { cn } from "cn";
import type { useDragMove } from "./moving";

/**
 * The handle a row is dragged by, with a mouse (on a touch screen it is
 * left out: the menu's Move up and Move down move items there, and with the
 * keyboard). `block`: the handle of a block in the design tree, which moves
 * only among the blocks: another icon, in the primary colour, so it doesn't
 * read as an item's.
 */
export function DragHandle({
  block = false,
  ...props
}: ReturnType<ReturnType<typeof useDragMove>["handleProps"]> & { block?: boolean }) {
  const Icon = block ? Grip : GripVertical;
  return (
    <span
      {...props}
      title={block ? "Drag to move the block (among the blocks)" : "Drag to move"}
      aria-hidden="true"
      className={cn(
        "inline-flex text-right cursor-grab active:cursor-grabbing pointer-coarse:hidden",
        block ? "text-primary/70 hover:text-primary" : "ml-[2.5px] text-muted-foreground hover:text-foreground",
      )}
    >
      <Icon className="h-4 w-4" />
    </span>
  );
}
