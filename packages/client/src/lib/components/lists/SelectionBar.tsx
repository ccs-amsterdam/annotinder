import type { ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import type { ListAction } from "./listAction";

/**
 * Above a list while items are selected: how many, the actions for all of
 * them, and clearing the selection (as Escape does). `children`: what an
 * action needs besides a button (e.g. the set to put units in).
 *
 * It always takes its (one line's) room, also with nothing selected: then
 * it is empty, so the list below never shifts when a selection begins or
 * ends. What doesn't fit on the line scrolls sideways instead of wrapping.
 */
export function SelectionBar({
  count,
  actions,
  onClear,
  children,
  className,
}: {
  count: number;
  actions: readonly ListAction[];
  onClear: () => void;
  children?: ReactNode;
  className?: string;
}) {
  const box = "flex h-8 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-xs";
  if (count === 0) return <div aria-hidden="true" className={cn(box, className)} />;
  return (
    <div
      role="toolbar"
      aria-label="Selected items"
      className={cn(box, "overflow-x-auto border bg-muted/50 whitespace-nowrap", className)}
    >
      <span className="shrink-0 px-0.5 font-medium tabular-nums">{count} selected</span>
      {actions.map((action) => (
        <Button
          key={action.label}
          size="xs"
          variant="outline"
          className={cn("h-6 shrink-0 gap-1 px-2", action.destructive && "text-destructive")}
          disabled={action.disabled}
          onClick={action.onSelect}
        >
          {action.icon && <action.icon className="h-3.5 w-3.5" aria-hidden="true" />}
          {action.label}
        </Button>
      ))}
      {children}
      <Button
        size="icon-xs"
        variant="ghost"
        className="ml-auto shrink-0"
        onClick={onClear}
        title="Clear selection (Esc)"
        aria-label="Clear selection"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
    </div>
  );
}
