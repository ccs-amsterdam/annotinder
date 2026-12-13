import { Plus, X } from "lucide-react";
import type { ExperimentOption } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * An experiment's conditions (contracts `ExperimentOptionSchema`): a value
 * each, with a random draw a weight (default 1), and with condition sets
 * the set whose units the group gets (`units`).
 */
export function ConditionsEditor({
  options,
  weights,
  linkable,
  onChange,
}: {
  options: ExperimentOption[];
  /** Show the weights (a random draw). */
  weights: boolean;
  /** The condition sets a group may get (not linked elsewhere in the design); absent: no condition sets. */
  linkable?: string[];
  onChange: (options: ExperimentOption[]) => void;
}) {
  const update = (index: number, patch: Partial<ExperimentOption>) =>
    onChange(
      options.map((o, i) => {
        if (i !== index) return o;
        const next = { ...o, ...patch };
        if (next.weight === undefined) delete next.weight;
        if (next.units === undefined) delete next.units;
        return next;
      }),
    );
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">Conditions</span>
      {options.map((option, index) => (
        <div key={index} className="flex items-center gap-2">
          <Input
            aria-label={`Condition ${index + 1}`}
            className="h-8 text-xs"
            value={option.value}
            onChange={(e) => update(index, { value: e.target.value })}
          />
          {weights && (
            <Input
              aria-label={`Weight of condition ${index + 1}`}
              placeholder="weight"
              type="number"
              title="Weight of this condition in the random draw (default 1)"
              value={option.weight ?? ""}
              onChange={(e) => update(index, { weight: e.target.value === "" ? undefined : Number(e.target.value) })}
              className="h-8 w-20 text-xs"
            />
          )}
          {linkable && (
            <UnitsSelect
              index={index}
              value={option.units}
              sets={linkable.filter((set) => set === option.units || !options.some((o) => o.units === set))}
              onChange={(units) => update(index, { units })}
            />
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 shrink-0"
            aria-label={`Remove condition ${index + 1}`}
            disabled={options.length <= 1}
            onClick={() => onChange(options.filter((_, i) => i !== index))}
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      ))}
      <Button
        variant="outline"
        size="sm"
        className="w-fit gap-1.5"
        onClick={() => onChange([...options, { value: `condition_${options.length + 1}` }])}
      >
        <Plus className="h-3.5 w-3.5" /> Add a condition
      </Button>
    </div>
  );
}

/** The condition set whose units a group gets (none: no units of its own). */
function UnitsSelect({
  index,
  value,
  sets,
  onChange,
}: {
  index: number;
  value: string | undefined;
  /** The sets it may get: not linked to another group, here or elsewhere. */
  sets: string[];
  onChange: (units: string | undefined) => void;
}) {
  return (
    <select
      aria-label={`Units of condition ${index + 1}`}
      className="h-8 w-44 shrink-0 rounded-md border border-input bg-background px-2 text-xs"
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || undefined)}
    >
      <option value="">No units of its own</option>
      {value !== undefined && !sets.includes(value) && <option value={value}>units: {value} (not available)</option>}
      {sets.map((set) => (
        <option key={set} value={set}>
          units: {set}
        </option>
      ))}
    </select>
  );
}
