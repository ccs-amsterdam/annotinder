import { useState } from "react";
import { conditionText, type UnitCondition, type UnitField, type UnitFilter } from "@annotinder/contracts";
import { Filter, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectClass } from "@/components/ui/select-class";
import { chipClass } from "@/components/ui/chip-class";

type Op = UnitCondition["op"];

const OPS: { op: Op; label: string }[] = [
  { op: "equals", label: "is" },
  { op: "contains", label: "contains" },
  { op: "range", label: "from … to" },
];

/** The condition the form holds, or null while it is incomplete. */
function conditionOf(field: string, op: Op, value: string, max: string): UnitCondition | null {
  if (!field) return null;
  if (op === "equals") return { field, op, value: value.trim() };
  if (op === "contains") return value.trim() ? { field, op, value: value.trim() } : null;
  const [lo, hi] = [value.trim(), max.trim()].map((v) => (v === "" ? undefined : Number(v)));
  if ((lo === undefined && hi === undefined) || Number.isNaN(lo) || Number.isNaN(hi)) return null;
  return { field, op, min: lo, max: hi };
}

/**
 * The Units page's filter on the units' columns, next to the sets: each
 * condition a chip (× removes it); the units must meet all. The server
 * finds the units (contracts unitFilter.ts).
 */
export function UnitsFilter({
  fields,
  filter,
  onChange,
}: {
  fields: readonly UnitField[];
  filter: UnitFilter;
  onChange: (filter: UnitFilter) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {filter.map((c, i) => (
        <span key={i} className={`${chipClass(true)} flex items-center gap-1`}>
          <span className="font-mono">{conditionText(c)}</span>
          <button
            type="button"
            aria-label={`Remove filter ${conditionText(c)}`}
            onClick={() => onChange(filter.filter((_, j) => j !== i))}
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      {open ? (
        <ConditionForm
          fields={fields}
          onAdd={(c) => {
            onChange([...filter, c]);
            setOpen(false);
          }}
          onCancel={() => setOpen(false)}
        />
      ) : (
        <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={() => setOpen(true)}>
          <Filter className="h-3.5 w-3.5" /> Filter
        </Button>
      )}
    </div>
  );
}

/** One condition: a column, how, and the value (or a range of numbers). */
function ConditionForm({
  fields,
  onAdd,
  onCancel,
}: {
  fields: readonly UnitField[];
  onAdd: (condition: UnitCondition) => void;
  onCancel: () => void;
}) {
  const [field, setField] = useState(fields[0]?.name ?? "");
  const [op, setOp] = useState<Op>("equals");
  const [value, setValue] = useState("");
  const [max, setMax] = useState("");
  const condition = conditionOf(field, op, value, max);
  const input = "h-7 w-28 text-xs";
  return (
    <form
      className="flex flex-wrap items-center gap-1.5 text-xs"
      onSubmit={(e) => {
        e.preventDefault();
        if (condition) onAdd(condition);
      }}
    >
      <select
        aria-label="Filter column"
        className={`${selectClass} h-7 font-mono`}
        value={field}
        onChange={(e) => setField(e.target.value)}
      >
        {fields.map((f) => (
          <option key={f.name} value={f.name}>
            {f.name}
          </option>
        ))}
      </select>
      <select
        aria-label="How"
        className={`${selectClass} h-7`}
        value={op}
        onChange={(e) => setOp(e.target.value as Op)}
      >
        {OPS.map((o) => (
          <option key={o.op} value={o.op}>
            {o.label}
          </option>
        ))}
      </select>
      {op === "range" ? (
        <>
          <Input
            aria-label="From"
            type="number"
            className={input}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          –
          <Input aria-label="To" type="number" className={input} value={max} onChange={(e) => setMax(e.target.value)} />
        </>
      ) : (
        <Input
          aria-label="Value"
          className={input}
          placeholder={op === "equals" ? "empty: no value" : ""}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      )}
      <Button type="submit" size="xs" disabled={!condition}>
        Add
      </Button>
      <Button type="button" size="xs" variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
    </form>
  );
}
