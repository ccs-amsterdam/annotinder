import { Fragment, useRef, useState, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, Ellipsis } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "cn";
import { isSubmenu, type ListAction, type ListSubmenu, type MenuEntry } from "./listAction";
import type { MenuPoint } from "./useLongPress";

/**
 * A row's "⋯" button and its menu of actions on that one item (`useRowMenu`
 * opens it in the other ways too: at the mouse or finger, `point`). Entries
 * with a `group` are shown under its heading, groups apart by a line; a
 * group of `inline` actions is one line of icon buttons; an action with an
 * `alt` has it as an icon button at its line's end (its name at the end of
 * the group's heading, e.g. Add below … Insert above); a submenu entry,
 * clicked (not hovered), shows its actions in the menu's place, under a
 * way back.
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
  // The submenu shown in the menu's place, if any (none again once the menu closes)
  const [shown, setShown] = useState<ListSubmenu | null>(null);
  const show = (next: ListSubmenu | null) => {
    shown?.onOpenChange?.(false);
    next?.onOpenChange?.(true);
    setShown(next);
  };
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (!open) setShown(null);
  }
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
        {shown ? (
          <Submenu submenu={shown} onBack={() => show(null)} />
        ) : (
          runs(actions).map((run, i, all) => {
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
                    {heading && <GroupHeading group={first.group!} alt={isSubmenu(first) ? undefined : first.alt?.group} />}
                    <Entry entry={first} onShow={show} />
                  </>
                )}
              </Fragment>
            );
          })
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const isInline = (entry: MenuEntry): boolean => !isSubmenu(entry) && !!entry.inline;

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

/** An action, or a submenu of them: clicked, it shows them (`onShow`). */
function Entry({ entry, onShow }: { entry: MenuEntry; onShow: (submenu: ListSubmenu) => void }) {
  if (!isSubmenu(entry)) return <MenuAction action={entry} />;
  return (
    <DropdownMenuItem
      disabled={entry.disabled}
      aria-haspopup="menu"
      onSelect={(e) => {
        // The menu stays open, showing the submenu's actions
        e.preventDefault();
        onShow(entry);
      }}
    >
      {entry.icon && <entry.icon aria-hidden="true" />}
      {entry.label}
      <ChevronRight aria-hidden="true" className="ml-auto" />
    </DropdownMenuItem>
  );
}

/** A submenu in the menu's place: a way back (its group and label), then its actions. */
function Submenu({ submenu, onBack }: { submenu: ListSubmenu; onBack: () => void }) {
  return (
    <>
      <DropdownMenuItem
        aria-label="Back"
        className="text-xs text-muted-foreground"
        onSelect={(e) => {
          e.preventDefault();
          onBack();
        }}
      >
        <ChevronLeft aria-hidden="true" />
        {submenu.group ? `${submenu.group} › ${submenu.label}` : submenu.label}
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      {submenu.items.map((action) => (
        <MenuAction key={action.label} action={action} />
      ))}
    </>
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
          onSelect={select(action)}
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

/** A group's name, and (its actions having an `alt`) that way's name at its end. */
function GroupHeading({ group, alt }: { group: string; alt?: string }) {
  if (!alt) return <DropdownMenuLabel>{group}</DropdownMenuLabel>;
  return (
    <DropdownMenuLabel className="flex items-center gap-4">
      <span>{group}</span>
      <span aria-hidden="true" className="ml-auto text-ember">
        {alt}
      </span>
    </DropdownMenuLabel>
  );
}

/** Choosing an action: it runs (and the menu closes). */
const select = (action: ListAction) => () => action.onSelect();

/** The actions' highlight handlers (`onHighlight`), for a menu item. */
const highlight = (action: ListAction) =>
  action.onHighlight
    ? { onFocus: () => action.onHighlight?.(true), onBlur: () => action.onHighlight?.(false) }
    : {};

function MenuAction({ action }: { action: ListAction }) {
  const { alt } = action;
  if (!alt) return <MenuItem action={action} />;
  return (
    <div className="flex items-center gap-0.5">
      <MenuItem action={action} className="min-w-0 flex-1" />
      <DropdownMenuItem
        disabled={alt.disabled}
        onSelect={select(alt)}
        aria-label={alt.label}
        title={alt.label}
        className="size-7 shrink-0 justify-center p-0 text-ember"
        {...highlight(alt)}
      >
        {alt.icon ? <alt.icon aria-hidden="true" className="text-ember" /> : alt.label}
      </DropdownMenuItem>
    </div>
  );
}

function MenuItem({ action, className }: { action: ListAction; className?: string }) {
  return (
    <DropdownMenuItem
      disabled={action.disabled}
      destructive={action.destructive}
      onSelect={select(action)}
      className={className}
      {...highlight(action)}
    >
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
