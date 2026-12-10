import { Plus, X } from "lucide-react";
import type { ExperimentOption } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * An experiment's conditions (contracts `ExperimentOptionSchema`): a value
 * each, and with a random draw a weight (default 1).
 */
export function ConditionsEditor({
  options,
  weights,
  onChange,
}: {
  options: ExperimentOption[];
  /** Show the weights (a random draw). */
  weights: boolean;
  onChange: (options: ExperimentOption[]) => void;
}) {
  const update = (index: number, patch: Partial<ExperimentOption>) =>
    onChange(
      options.map((o, i) => {
        if (i !== index) return o;
        const next = { ...o, ...patch };
        if (next.weight === undefined) delete next.weight;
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
