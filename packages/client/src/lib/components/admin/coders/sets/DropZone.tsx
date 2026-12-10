import { useState, type DragEvent, type ReactNode } from "react";
import { SET_DRAG_TYPE } from "../../../../admin/coderSetBoxes";

/** Where a dragged set can be dropped (a coder's sets, or the unassigned ones): `onDrop` gets the set's name. */
export function DropZone({
  label,
  onDrop,
  className,
  children,
}: {
  label: string;
  onDrop: (set: string) => void;
  className?: string;
  children: ReactNode;
}) {
  const [over, setOver] = useState(false);
  const accepts = (e: DragEvent) => e.dataTransfer.types.includes(SET_DRAG_TYPE);
  return (
    <div
      aria-label={label}
      className={`${className ?? ""} rounded-md transition-colors ${over ? "bg-primary/10 ring-1 ring-primary/40" : ""}`}
      onDragOver={(e) => {
        if (!accepts(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const name = e.dataTransfer.getData(SET_DRAG_TYPE);
        if (!name) return;
        e.preventDefault();
        onDrop(name);
      }}
    >
      {children}
    </div>
  );
}
