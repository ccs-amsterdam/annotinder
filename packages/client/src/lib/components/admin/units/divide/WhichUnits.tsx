import type { WhichChoice } from "../../../../admin/divideUnits";

/** One choice of units, with how many there are (undefined: not offered). */
export type WhichCounts = Partial<Record<WhichChoice, number>>;

const LABELS: Record<WhichChoice, string> = {
  all: "All units",
  selection: "The selected units",
  filter: "The units of the filter",
  empty: "The units without a value",
};

/** Which units are divided: all, the selected ones, the filter's, or those without a value (where offered). */
export function WhichUnits({
  counts,
  value,
  onChange,
}: {
  counts: WhichCounts;
  value: WhichChoice;
  onChange: (which: WhichChoice) => void;
}) {
  const offered = (Object.keys(LABELS) as WhichChoice[]).filter((w) => counts[w] !== undefined);
  return (
    <fieldset className="flex flex-col gap-1 text-xs">
      <legend className="mb-1 font-semibold">Which units</legend>
      {offered.map((which) => (
        <label key={which} className="flex items-center gap-2">
          <input type="radio" name="which-units" checked={value === which} onChange={() => onChange(which)} />
          {LABELS[which]} ({counts[which]})
        </label>
      ))}
    </fieldset>
  );
}
