import type { Divide } from "@annotinder/contracts";
import { Input } from "@/components/ui/input";
import { HelpButton } from "../../../help/HelpButton";
import { numberOrUndefined, range } from "../unitLoop/helpers";

// The numbers of divided units (contracts `DivideSchema`): coders per unit,
// units per coder, and the batch size, each with a help icon.

/** Divided units' numbers as a small grid, then the batch size. */
export function DivideEditor({
  divide,
  units,
  onChange,
}: {
  divide: Divide;
  /** How many units the study has (to show a batch as a share of them); undefined while unknown. */
  units: number | undefined;
  onChange: (divide: Divide) => void;
}) {
  const set = (next: Partial<Divide>) => {
    const merged: Divide = { ...divide, ...next };
    for (const key of Object.keys(merged) as (keyof Divide)[]) if (merged[key] === undefined) delete merged[key];
    onChange(merged);
  };
  return (
    <div className="flex flex-col gap-3 text-xs">
      <div className="grid grid-cols-[auto_5.5rem_5.5rem] items-center gap-x-2 gap-y-1.5">
        <span />
        <span className="font-semibold text-muted-foreground">at least</span>
        <span className="font-semibold text-muted-foreground">at most</span>
        <UnitsPerCoder divide={divide} set={set} />
        <CodersPerUnit divide={divide} set={set} />
      </div>
      <p className="text-[11px] text-muted-foreground">
        Each unit gets at least this many coders first. When no unit needs more, coders get units up to the most, the
        least coded first. Without a most, the least is also the most. A “Stop this unit” item in a unit block can stop
        a unit sooner.
      </p>
      <BatchSize size={divide.batchSize} units={units} onChange={(batchSize) => set({ batchSize })} />
    </div>
  );
}

type Set = (next: Partial<Divide>) => void;
const numberInput = "h-8 w-full text-xs";

/** The row of units per coder (per part of the study). */
function UnitsPerCoder({ divide, set }: { divide: Divide; set: Set }) {
  const { min, max } = divide.unitsPerCoder ?? {};
  return (
    <>
      <RowName
        name="Units per coder"
        help="Per part of the study. At least: while a coder has fewer, they also get units past the most coders per unit. At most: a coder gets no more (a coder's custom max on the Coders page replaces it)."
      />
      <Input
        type="number"
        min={1}
        className={numberInput}
        aria-label="Min units per coder"
        title="While a coder has fewer, they also get units past the most coders per unit, as long as the units haven't stopped"
        value={min ?? ""}
        placeholder="none"
        onChange={(e) => set({ unitsPerCoder: range(numberOrUndefined(e.target.value), max) })}
      />
      <Input
        type="number"
        min={1}
        className={numberInput}
        aria-label="Max units per coder"
        value={max ?? ""}
        placeholder="no limit"
        onChange={(e) => set({ unitsPerCoder: range(min, numberOrUndefined(e.target.value)) })}
      />
    </>
  );
}

/** The row of coders per unit: the least and the most. */
function CodersPerUnit({ divide, set }: { divide: Divide; set: Set }) {
  const { min, max } = divide.codersPerUnit ?? {};
  return (
    <>
      <RowName
        name="Coders per unit"
        help="At least: every unit gets this many coders first. At most: when no unit needs more coders, units go out again up to this many, the least coded first. Empty: the least is also the most."
      />
      <Input
        type="number"
        min={1}
        className={numberInput}
        aria-label="Coders per unit"
        value={min ?? 1}
        onChange={(e) => {
          const n = Number(e.target.value) || 1;
          // The most coders can't be below the number needed: it follows upwards.
          set({ codersPerUnit: range(n, max !== undefined && max < n ? n : max) });
        }}
      />
      <Input
        type="number"
        min={1}
        className={numberInput}
        aria-label="Max coders per unit"
        value={max ?? ""}
        placeholder="= at least"
        onChange={(e) => set({ codersPerUnit: range(min, numberOrUndefined(e.target.value)) })}
      />
    </>
  );
}

/** A row's name with its help icon. */
function RowName({ name, help }: { name: string; help: string }) {
  return (
    <span className="flex items-center gap-1 font-semibold">
      {name}
      <HelpButton label={`Help: ${name.toLowerCase()}`}>{help}</HelpButton>
    </span>
  );
}

/** A batch's size, with what it means for this study (empty: all units). */
function BatchSize({
  size,
  units,
  onChange,
}: {
  size: number | undefined;
  units: number | undefined;
  onChange: (size: number | undefined) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 font-semibold">
          Units in a batch
          <Input
            type="number"
            min={1}
            className="h-8 w-20 text-xs"
            aria-label="Units in a batch"
            value={size ?? ""}
            placeholder="all"
            onChange={(e) => onChange(numberOrUndefined(e.target.value))}
          />
          {size !== undefined && units !== undefined && units > 0 && (
            <span className="text-muted-foreground">
              {size} of {units} units ({Math.round((Math.min(size, units) / units) * 100)}%)
            </span>
          )}
        </label>
        <HelpButton label="Help: units in a batch">
          The units that go out next, in a random order. Empty: all units, so every unit gets its first coder before any
          gets a second.
        </HelpButton>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Units go out in a random order, from a rolling batch: the next units that need coders. A unit with its coders
        makes room for the next. Empty: one batch of all units, so every unit gets its first coder before any gets a
        second (the least bias, but units are done only near the end). With a batch, units are done along the way: if
        you stop early, about this many are half coded. Make it at least as large as the number of coders who work at
        the same time.
      </p>
    </div>
  );
}
