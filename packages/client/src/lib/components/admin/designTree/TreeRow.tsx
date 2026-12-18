import type { ComponentProps, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "cn";
import { useTreeEditable } from "./context";

/**
 * A row's column at one level of the tree (index.css `.tree-rail-*`): the
 * main line on the left, a branch's line one column in. `none`: no line
 * (below the last twig of a level). A unit block's first item: `loop` (or
 * `loopend`, the block's line ending there) where its own line forks off,
 * and `start` (or `twig`, its only item) where that line begins.
 */
export type Rail = "pass" | "tee" | "end" | "root" | "node" | "none" | "loop" | "loopend" | "start" | "twig";

/** The width of the column on the left of an editable tree's rows that holds their drag handles. */
export const HANDLE_COLUMN = 20;

/**
 * The lines of a row, a column per level; `knot` sits on the last column's
 * line. In an editable tree they come after a column for the row's drag
 * handle (`handle`; empty on rows that aren't dragged), the same on every
 * row so the lines line up.
 */
export function Rails({ rails, knot, handle }: { rails: Rail[]; knot?: ReactNode; handle?: ReactNode }) {
  const editable = useTreeEditable();
  return (
    <>
      {editable && (
        <span className="flex shrink-0 items-center" style={{ width: HANDLE_COLUMN }}>
          {handle}
        </span>
      )}
      {rails.map((rail, i) => (
        <span key={i} aria-hidden className={`tree-rail tree-rail-${rail}`}>
          {i === rails.length - 1 && knot}
        </span>
      ))}
    </>
  );
}

/** A knot on the line: a small box with an icon (a loop's, a layout's, the start's). */
export function Knot({
  icon: Icon,
  className,
  iconClass,
}: {
  icon: LucideIcon;
  className?: string;
  iconClass?: string;
}) {
  return (
    <span className={cn("tree-knot h-[18px] w-[18px]", className)}>
      <Icon className={cn("h-[11px] w-[11px]", iconClass)} strokeWidth={2.6} />
    </span>
  );
}

interface TreeRowProps extends Omit<ComponentProps<"div">, "children"> {
  /** The lines on the left, a column per level. */
  rails?: Rail[];
  knot?: ReactNode;
  /** Left-hand content (label, "Move here" button, ...). */
  children?: ReactNode;
  /** Right-hand action buttons. */
  actions?: ReactNode;
  /** The drag handle, on the far left (dimmed with the actions). */
  handle?: ReactNode;
  /** When true, actions are dimmed until the row is hovered. */
  dimActions?: boolean;
  className?: string;
}

/**
 * Layout primitive shared by every row in the tree, so all rows have the
 * same height and action column, and the lines of rows above and below
 * meet. Other props go on the row (an item row's menu, selection and drag). Rows never change size, so nothing shifts on hover or when
 * entering move mode.
 */
export function TreeRow({
  rails = [],
  knot,
  children,
  actions,
  handle,
  dimActions = false,
  className,
  ...props
}: TreeRowProps) {
  const dim =
    dimActions &&
    "opacity-30 group-hover:opacity-100 focus-within:opacity-100 has-[[data-open]]:opacity-100 has-[[data-state=open]]:opacity-100";
  return (
    <div
      {...props}
      className={cn("group relative flex h-8 items-center rounded px-2 text-sm transition-colors", className)}
    >
      <Rails
        rails={rails}
        knot={knot}
        handle={handle && <span className={cn("flex transition-opacity", dim)}>{handle}</span>}
      />
      <div className="flex min-w-0 flex-1 items-center gap-1">{children}</div>
      {actions && (
        <div className={cn("ml-1 flex shrink-0 items-center gap-0.5 transition-opacity", dim)}>{actions}</div>
      )}
    </div>
  );
}

/** A line marking where something will be inserted: on the top edge of its (relative) parent. */
export function InsertionLine() {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex -translate-y-1/2 items-center">
      <div className="h-1 w-1 shrink-0 rounded-full bg-primary/50" />
      <div className="h-px flex-1 bg-primary/25" />
    </div>
  );
}

interface ActionButtonProps extends ComponentProps<"button"> {
  icon: LucideIcon;
  destructive?: boolean;
}

/** Small icon button for the row's action column. */
export function ActionButton({ icon: Icon, destructive = false, className, ...props }: ActionButtonProps) {
  return (
    <button
      type="button"
      className={cn(
        "flex h-[22px] w-[22px] cursor-pointer items-center justify-center rounded text-muted-foreground",
        destructive ? "hover:bg-destructive/10 hover:text-destructive" : "hover:bg-muted hover:text-foreground",
        className,
      )}
      {...props}
    >
      <Icon className="h-3.5 w-3.5" />
    </button>
  );
}
