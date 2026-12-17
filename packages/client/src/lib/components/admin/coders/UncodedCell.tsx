import { useState } from "react";
import { Diff } from "lucide-react";
import type { Assignment } from "@annotinder/contracts";
import { changeText } from "../../../admin/teamUnits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * A coder's uncoded units ("I assign them"): the number, with an icon;
 * either opens a popover to set how many (`UncodedPopover`). A changed
 * number shows in colour, with the change below it; it is a draft until
 * Save.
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
  const [open, setOpen] = useState(false);
  const uncoded = preview.uncoded(coder);
  const room = preview.room(coder);
  const max = preview.perUnit;
  const full = `Every unit has ${max} coder${max === 1 ? "" : "s"}: raise the max in the setup`;
  const colour = change > 0 ? "text-emerald-700 dark:text-emerald-400" : change < 0 ? "text-destructive" : "";
  const fixed = uncoded === 0 && room === 0;
  return (
    <span className="inline-flex flex-col items-end">
      <Popover open={open} onOpenChange={setOpen}>
        <span title={fixed ? `No uncoded units. ${full}` : undefined}>
          <PopoverTrigger asChild>
            <Button
              type="button"
              size="xs"
              variant="ghost"
              aria-label={`Change the units of ${label}`}
              disabled={fixed}
              className="gap-1"
            >
              <span className={`min-w-6 text-right tabular-nums ${colour}`}>{uncoded}</span>
              <Diff className="h-3 w-3 text-muted-foreground" />
            </Button>
          </PopoverTrigger>
        </span>
        <PopoverContent aria-label={`Change the units of ${label}`} className="w-72 text-sm">
          {open && (
            <UncodedPopover
              uncoded={uncoded}
              most={uncoded + room}
              full={full}
              onApply={(n) => {
                onChange(n - uncoded);
                setOpen(false);
              }}
            />
          )}
        </PopoverContent>
      </Popover>
      {change !== 0 && <span className={`text-[11px] tabular-nums ${colour}`}>{changeText(change)}</span>}
    </span>
  );
}

/** The coder's uncoded units as a number from 0 to `most`, with Remove all and Max beside it; Set applies it. */
function UncodedPopover({
  uncoded,
  most,
  full,
  onApply,
}: {
  uncoded: number;
  most: number;
  /** Why there can't be more. */
  full: string;
  onApply: (n: number) => void;
}) {
  const [n, setN] = useState(uncoded);
  const clamp = (value: number) => Math.max(0, Math.min(most, Math.floor(value) || 0));
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onApply(clamp(n));
      }}
    >
      <div className="flex items-center gap-1">
        <Button type="button" size="xs" variant="outline" disabled={uncoded === 0} onClick={() => setN(0)}>
          Remove all
        </Button>
        <Input
          type="number"
          min={0}
          max={most}
          aria-label="Uncoded units"
          className="h-7 w-16 text-center"
          value={n}
          onChange={(e) => setN(clamp(Number(e.target.value)))}
        />
        <Button type="button" size="xs" variant="outline" disabled={most === uncoded} onClick={() => setN(most)}>
          Max ({most})
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        From 0 to {most}.{uncoded === 0 && " No uncoded units to remove."}
        {most === uncoded && ` ${full}.`}
      </p>
      <Button type="submit" size="xs" disabled={clamp(n) === uncoded}>
        Set to {clamp(n)}
      </Button>
    </form>
  );
}
