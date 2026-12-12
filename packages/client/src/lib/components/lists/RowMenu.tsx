import { Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ListAction } from "./listAction";

/** A row's "⋯" button and its menu of actions on that one item (`useRowMenu` opens it in the other ways too). */
export function RowMenu({
  label,
  actions,
  open,
  onOpenChange,
  className,
}: {
  /** The button's accessible name, e.g. "Actions for Anna". */
  label: string;
  actions: readonly ListAction[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The button's, e.g. a smaller size in a dense list. */
  className?: string;
}) {
  return (
    <DropdownMenu modal={false} open={open} onOpenChange={onOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" className={className} aria-label={label} title="Actions">
          <Ellipsis className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent aria-label={label}>
        {actions.map((action) => (
          <DropdownMenuItem
            key={action.label}
            disabled={action.disabled}
            destructive={action.destructive}
            onSelect={action.onSelect}
          >
            {action.icon && <action.icon aria-hidden="true" />}
            {action.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
