import { Fragment, useRef, type KeyboardEvent } from "react";
import { Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "cn";
import { isSubmenu, type ListAction, type MenuEntry } from "./listAction";
import type { MenuPoint } from "./useLongPress";

/**
 * A row's "⋯" button and its menu of actions on that one item (`useRowMenu`
 * opens it in the other ways too: at the mouse or finger, `point`). Entries
 * with a `group` are shown under its heading, groups apart by a line; a
 * group of `inline` actions is one line of icon buttons; a submenu opens to
 * the side.
 *
 * The menu hangs from an anchor of no size (Radix's trigger): over the
 * button, or at the point; the button opens it as a trigger would (a click,
 * Enter, Space, the down arrow), and gets the focus back when it closes.
 */
export function RowMenu({
  label,
  actions,
  open,
  onOpenChange,
  point = null,
  className,
}: {
  /** The button's accessible name, e.g. "Actions for Anna". */
  label: string;
  actions: readonly MenuEntry[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Where it was opened (a right-click, a long press): the menu opens there; null: at the button. */
  point?: MenuPoint | null;
  /** The button's, e.g. a smaller size in a dense list. */
  className?: string;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " " && e.key !== "ArrowDown") return;
    e.preventDefault();
    onOpenChange(e.key === "ArrowDown" || !open);
  };
  return (
    <DropdownMenu modal={false} open={open} onOpenChange={onOpenChange}>
      <span className="relative inline-flex">
        <Button
          ref={button}
          variant="ghost"
          size="icon-sm"
          className={className}
          aria-label={label}
          aria-haspopup="menu"
          aria-expanded={open}
          title="Actions"
          onClick={() => onOpenChange(!open)}
          onKeyDown={onKeyDown}
        >
          <Ellipsis className="h-4 w-4" />
        </Button>
        <DropdownMenuTrigger asChild>
          <span
            aria-hidden="true"
            className={cn("pointer-events-none", point ? "fixed size-0" : "absolute inset-0")}
            style={point ? { left: point.x, top: point.y } : undefined}
          />
        </DropdownMenuTrigger>
      </span>
      <DropdownMenuContent
        aria-label={label}
        {...(point ? { align: "start" as const, sideOffset: 2 } : {})}
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          button.current?.focus({ preventScroll: true });
        }}
      >
        {runs(actions).map((run, i, all) => {
          const first = run[0]!;
          const previous = all[i - 1]?.at(-1);
          const newGroup = i > 0 && first.group !== previous?.group;
          const heading = first.group && first.group !== previous?.group;
          return (
            <Fragment key={`${first.group ?? ""}/${first.label}`}>
              {newGroup && <DropdownMenuSeparator />}
              {isInline(first) ? (
                <InlineActions group={heading ? first.group : undefined} actions={run as ListAction[]} />
              ) : (
                <>
                  {heading && <DropdownMenuLabel>{first.group}</DropdownMenuLabel>}
                  <Entry entry={first} />
                </>
              )}
            </Fragment>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const isInline = (entry: MenuEntry): entry is ListAction => !isSubmenu(entry) && !!entry.inline;

/** The entries, one per run, except inline actions of one group: those together. */
function runs(actions: readonly MenuEntry[]): MenuEntry[][] {
  const result: MenuEntry[][] = [];
  for (const entry of actions) {
    const last = result.at(-1);
    if (last && isInline(entry) && isInline(last[0]!) && last[0]!.group === entry.group) last.push(entry);
    else result.push([entry]);
  }
  return result;
}

/** An action, or a submenu of them. */
function Entry({ entry }: { entry: MenuEntry }) {
  if (!isSubmenu(entry)) return <MenuAction action={entry} />;
  return (
    <DropdownMenuSub onOpenChange={entry.onOpenChange}>
      <DropdownMenuSubTrigger disabled={entry.disabled}>
        {entry.icon && <entry.icon aria-hidden="true" />}
        {entry.label}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        {entry.items.map((action) => (
          <MenuAction key={action.label} action={action} />
        ))}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}

/** A group of inline actions: its heading, then the actions as icon buttons on the same line. */
function InlineActions({ group, actions }: { group?: string; actions: ListAction[] }) {
  return (
    <div className="flex items-center gap-0.5 py-0.5 pr-0.5 pl-2">
      {group && <span className="mr-auto pr-3 text-xs text-muted-foreground">{group}</span>}
      {actions.map((action) => (
        <DropdownMenuItem
          key={action.label}
          disabled={action.disabled}
          onSelect={action.onSelect}
          aria-label={action.label}
          title={action.label}
          className="size-7 justify-center p-0"
        >
          {action.icon ? <action.icon aria-hidden="true" /> : action.label}
        </DropdownMenuItem>
      ))}
    </div>
  );
}

function MenuAction({ action }: { action: ListAction }) {
  return (
    <DropdownMenuItem disabled={action.disabled} destructive={action.destructive} onSelect={action.onSelect}>
      {action.icon && <action.icon aria-hidden="true" />}
      {action.description ? (
        <span className="flex flex-col">
          <span>{action.label}</span>
          <span className="text-[11px] text-muted-foreground">{action.description}</span>
        </span>
      ) : (
        action.label
      )}
    </DropdownMenuItem>
  );
}
