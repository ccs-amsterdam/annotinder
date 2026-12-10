import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { coderLabel, type CoderResponse, type CoderSet } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * A set's menu: "Assign to…" another coder or nobody (sets nobody started),
 * or a new set from the units its coder hasn't got yet (started sets).
 */
export function SetMenu({
  set,
  coders,
  onAssign,
  onSplit,
}: {
  set: CoderSet;
  coders: readonly CoderResponse[];
  onAssign: (coder: string | null) => void;
  onSplit: () => void;
}) {
  const [open, setOpen] = useState(false);
  const choose = (act: () => void) => () => {
    setOpen(false);
    act();
  };
  const others = coders.filter((c) => c.coder !== set.coder);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="h-5 w-5" aria-label={`Actions for set ${set.name}`}>
          <MoreHorizontal className="h-3.5 w-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-72 w-60 overflow-y-auto p-1.5" role="menu">
        {set.started ? (
          <MenuItem onClick={choose(onSplit)}>
            New set from uncoded units
            <span className="block text-xs text-muted-foreground">
              The units its coder hasn&apos;t got yet become a set without a coder.
            </span>
          </MenuItem>
        ) : (
          <>
            <p className="px-2 py-1 text-xs text-muted-foreground">Assign to…</p>
            {others.map((c) => (
              <MenuItem key={c.coder} onClick={choose(() => onAssign(c.coder))}>
                {coderLabel(c)}
              </MenuItem>
            ))}
            {set.coder !== null && <MenuItem onClick={choose(() => onAssign(null))}>Nobody (unassigned)</MenuItem>}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

function MenuItem({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className="block w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
    >
      {children}
    </button>
  );
}
