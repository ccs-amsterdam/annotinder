import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ListAction } from "./listAction";

/**
 * Above a list while items are selected: how many, the actions for all of
 * them, and clearing the selection (as Escape does). `children`: what an
 * action needs besides a button (e.g. the set to put units in).
 */
export function SelectionBar({
  count,
  actions,
  onClear,
  children,
}: {
  count: number;
  actions: readonly ListAction[];
  onClear: () => void;
  children?: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <div
      role="toolbar"
      aria-label="Selected items"
      className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/50 px-2 py-1.5 text-sm"
    >
      <span className="font-medium tabular-nums">{count} selected</span>
      {actions.map((action) => (
        <Button
          key={action.label}
          size="xs"
          variant="outline"
          className={`gap-1.5 ${action.destructive ? "text-destructive" : ""}`}
          disabled={action.disabled}
          onClick={action.onSelect}
        >
          {action.icon && <action.icon className="h-3.5 w-3.5" aria-hidden="true" />}
          {action.label}
        </Button>
      ))}
      {children}
      <Button size="xs" variant="ghost" className="ml-auto gap-1" onClick={onClear}>
        <X className="h-3.5 w-3.5" aria-hidden="true" /> Clear selection
      </Button>
    </div>
  );
}
