import { X } from "lucide-react";
import { selectClass } from "@/components/ui/select-class";

/** The most columns to order or stratify by. */
const MOST = 5;

/** Columns chosen in order (order by, stratify by): each a chip to remove, and a dropdown to add one. */
export function ColumnsChoice({
  label,
  fields,
  value,
  onChange,
}: {
  label: string;
  fields: readonly string[];
  value: readonly string[];
  onChange: (columns: string[]) => void;
}) {
  const left = fields.filter((f) => !value.includes(f));
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="w-24 font-semibold">{label}</span>
      {value.length === 0 && <span className="text-muted-foreground">none</span>}
      {value.map((column) => (
        <span key={column} className="flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono">
          {column}
          <button
            type="button"
            aria-label={`Remove ${column} from ${label.toLowerCase()}`}
            onClick={() => onChange(value.filter((c) => c !== column))}
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      {left.length > 0 && value.length < MOST && (
        <select
          aria-label={`Add a column to ${label.toLowerCase()}`}
          className={`${selectClass} h-7 font-mono`}
          value=""
          onChange={(e) => e.target.value && onChange([...value, e.target.value])}
        >
          <option value="">+ column</option>
          {left.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
