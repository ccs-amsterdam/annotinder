import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import type { Assignment } from "@annotinder/contracts";
import { changeText } from "../../../admin/teamUnits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * A coder's uncoded units ("I assign them"), with − and +: each opens a
 * popover for how many to take away or add. A changed number shows in
 * colour, with the change below it; it is a draft until Save.
 */
export function UncodedCell({
  coder,
  label,
  preview,
  change,
  onChange,
}: {
  coder: string;
  /** How the table names the coder. */
  label: string;
  /** The assignment with the page's changes. */
  preview: Assignment;
  /** The coder's change so far (0: none). */
  change: number;
  onChange: (by: number) => void;
}) {
  const uncoded = preview.uncoded(coder);
  const colour = change > 0 ? "text-emerald-700 dark:text-emerald-400" : change < 0 ? "text-destructive" : "";
  return (
    <span className="inline-flex flex-col items-end">
      <span className="inline-flex items-center gap-1">
        <ChangePopover
          label={`Take units from ${label}`}
          action="Take away"
          disabled={uncoded === 0}
          most={() => uncoded}
          onApply={(n) => onChange(-n)}
        >
          <Minus className="h-3 w-3" />
        </ChangePopover>
        <span className={`min-w-6 text-center tabular-nums ${colour}`}>{uncoded}</span>
        <ChangePopover
          label={`Add units to ${label}`}
          action="Add"
          disabled={!preview.canAdd(coder)}
          most={() => preview.room(coder)}
          onApply={onChange}
        >
          <Plus className="h-3 w-3" />
        </ChangePopover>
      </span>
      {change !== 0 && <span className={`text-[11px] tabular-nums ${colour}`}>{changeText(change)}</span>}
    </span>
  );
}

/** A − or + button, and its popover: a number (with −10, +10 and all), then Add or Take away. */
function ChangePopover({
  label,
  action,
  disabled,
  most,
  onApply,
  children,
}: {
  label: string;
  action: string;
  disabled: boolean;
  /** The most it can be (counted when the popover opens). */
  most: () => number;
  onApply: (n: number) => void;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [max, setMax] = useState(0);
  const [n, setN] = useState(1);
  const clamp = (value: number) => Math.max(1, Math.min(max, Math.floor(value) || 1));
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setMax(most());
          setN(1);
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <Button type="button" size="icon-xs" variant="ghost" aria-label={label} disabled={disabled}>
          {children}
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label={label} className="flex w-60 flex-col gap-2 text-sm">
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            onApply(clamp(n));
            setOpen(false);
          }}
        >
          <div className="flex items-center gap-1">
            <Button type="button" size="xs" variant="outline" onClick={() => setN(clamp(n - 10))}>
              −10
            </Button>
            <Input
              type="number"
              min={1}
              max={max}
              aria-label="Units"
              className="h-7 w-16 text-center"
              value={n}
              onChange={(e) => setN(Number(e.target.value))}
            />
            <Button type="button" size="xs" variant="outline" onClick={() => setN(clamp(n + 10))}>
              +10
            </Button>
            <Button type="button" size="xs" variant="outline" onClick={() => setN(max)}>
              All ({max})
            </Button>
          </div>
          <Button type="submit" size="xs">
            {action} {clamp(n)}
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}
