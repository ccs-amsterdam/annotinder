import type { UnitField } from "@annotinder/contracts";
import { FIELD_TYPE_ICON, fieldTypeLabel } from "./fieldTypes";

/** A unit field's name with an icon for its type. */
export function FieldBadge({ field }: { field: UnitField }) {
  const Icon = FIELD_TYPE_ICON[field.type];
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-xs text-foreground"
      title={`${field.name}: ${fieldTypeLabel(field.type)}`}
    >
      <Icon className="h-3 w-3 text-muted-foreground" />
      <span className="font-mono">{field.name}</span>
    </span>
  );
}
