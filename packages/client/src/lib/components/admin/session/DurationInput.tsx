import { useState } from "react";

const UNITS = [
  { label: "minutes", minutes: 1 },
  { label: "hours", minutes: 60 },
  { label: "days", minutes: 24 * 60 },
] as const;

/** The largest unit a number of minutes is a whole number of. */
function unitOf(minutes: number) {
  return [...UNITS].reverse().find((u) => minutes > 0 && minutes % u.minutes === 0) ?? UNITS[0];
}

/** A length of time, in minutes, as a number and a unit (minutes, hours, days); kept between `min` and `max`. */
export function DurationInput({
  minutes,
  onChange,
  label,
  min = 0,
  max,
  disabled = false,
}: {
  minutes: number;
  onChange: (minutes: number) => void;
  /** The number's accessible name. */
  label: string;
  min?: number;
  max: number;
  disabled?: boolean;
}) {
  const [unit, setUnit] = useState(() => unitOf(minutes));
  const amount = Math.round(minutes / unit.minutes);
  const set = (next: number) => onChange(Math.max(min, Math.min(max, next)));

  return (
    <span className="inline-flex items-center gap-1.5">
      <input
        type="number"
        aria-label={label}
        min={min}
        value={amount}
        disabled={disabled}
        onChange={(e) => set((Number(e.target.value) || 0) * unit.minutes)}
        className="h-8 w-16 rounded-md border border-input bg-background px-2 text-sm disabled:opacity-50"
      />
      <select
        aria-label="Unit of time"
        value={unit.label}
        disabled={disabled}
        onChange={(e) => {
          const next = UNITS.find((u) => u.label === e.target.value) ?? UNITS[0];
          setUnit(next);
          set(amount * next.minutes);
        }}
        className="h-8 rounded-md border border-input bg-background px-2 text-sm disabled:opacity-50"
      >
        {UNITS.map((u) => (
          <option key={u.label} value={u.label}>
            {u.label}
          </option>
        ))}
      </select>
    </span>
  );
}
