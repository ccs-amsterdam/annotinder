import { Database, Trash2 } from "lucide-react";
import type { OptionsFrom } from "@annotinder/contracts";
import { selectClass } from "@/components/ui/select-class";
import { cn } from "cn";
import { moveActions } from "../../lists/moving";
import { RowMenu } from "../../lists/RowMenu";
import { useRowMenu } from "../../lists/useRowMenu";
import { OPTION_ROW } from "./OptionRow";

/** A place options from data can come from: `$unit.<list field>` or `$var.<span question>`. */
export interface OptionSource {
  from: string;
  label: string;
}

/** The options from data, as one fixed row among the options; its menu moves or removes it. */
export function OptionsFromRow({
  from,
  at,
  count,
  onPlace,
  onRemove,
}: {
  from: OptionsFrom;
  /** Before option `at` (`count`: after the last). */
  at: number;
  /** How many options there are. */
  count: number;
  onPlace: (at: number) => void;
  onRemove: () => void;
}) {
  const { rowProps, menu } = useRowMenu();
  const actions = [
    ...moveActions(at, count + 1, (_, to) => onPlace(to)),
    { label: "Remove", icon: Trash2, destructive: true, onSelect: onRemove },
  ];
  return (
    <div {...rowProps} className={cn(OPTION_ROW, "focus-visible:outline-2 focus-visible:outline-ring")}>
      <span />
      <span className="flex w-5 justify-center justify-self-end text-muted-foreground">
        <Database className="size-3.5" />
      </span>
      <div
        className="col-span-3 flex h-8 items-center gap-1.5 rounded-md border border-dashed border-border bg-muted/30 px-2 text-xs text-foreground"
        title="Options from data, made for each unit: they can't be edited here"
      >
        Options from <span className="font-mono">{from.from}</span>
        <span className="text-muted-foreground">
          {from.from.startsWith("$var.") ? "(one per span; the span's id is stored)" : "(the unit's list)"}
        </span>
      </div>
      <span className="flex justify-end">
        <RowMenu label="Actions for options from data" actions={actions} {...menu} />
      </span>
    </div>
  );
}

/** "+ Options from data…": picks where they come from. */
export function OptionsFromSelect({ sources, onPick }: { sources: OptionSource[]; onPick: (from: string) => void }) {
  return (
    <select
      aria-label="Add options from data"
      className={selectClass}
      value=""
      onChange={(e) => e.target.value && onPick(e.target.value)}
    >
      <option value="">+ Options from data…</option>
      {sources.map((s) => (
        <option key={s.from} value={s.from}>
          {s.label}
        </option>
      ))}
    </select>
  );
}
