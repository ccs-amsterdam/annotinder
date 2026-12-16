import { Input } from "@/components/ui/input";

/** How many sets (parts, groups), or their names, and how many of them each unit is in (groups). */
export function SetNamesFields({
  what,
  count,
  countFixed,
  onCountChange,
  namesText,
  onNamesTextChange,
  placeholder,
  perUnit,
  onPerUnitChange,
}: {
  /** "parts" or "groups". */
  what: string;
  count: number;
  /** The names are given (typed, or the column's values): as many sets as names. */
  countFixed: boolean;
  onCountChange: (count: number) => void;
  namesText: string;
  onNamesTextChange: (text: string) => void;
  placeholder: string;
  /** Groups only: sets per unit. */
  perUnit?: number;
  onPerUnitChange?: (perUnit: number) => void;
}) {
  const number = (value: string) => Math.max(1, Number(value) || 1);
  return (
    <div className="flex flex-col gap-2 text-xs">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 font-semibold">
          Number of {what}
          <Input
            type="number"
            min={1}
            className="h-8 w-20 text-xs font-normal"
            value={count}
            disabled={countFixed}
            onChange={(e) => onCountChange(number(e.target.value))}
          />
        </label>
        {onPerUnitChange && (
          <label className="flex flex-col gap-1 font-semibold">
            {what[0]!.toUpperCase() + what.slice(1)} per unit
            <Input
              type="number"
              min={1}
              className="h-8 w-20 text-xs font-normal"
              value={perUnit}
              onChange={(e) => onPerUnitChange(number(e.target.value))}
            />
          </label>
        )}
      </div>
      <label className="flex flex-col gap-1 font-semibold">
        Names (optional): one per line
        <textarea
          aria-label="Names"
          className="min-h-16 rounded-md border border-input bg-background px-2 py-1 font-mono text-sm font-normal"
          value={namesText}
          placeholder={placeholder}
          onChange={(e) => onNamesTextChange(e.target.value)}
        />
      </label>
    </div>
  );
}
