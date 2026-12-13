import type { UnitField } from "@annotinder/contracts";
import { FIELD_TYPE_ICON, fieldTypeLabel } from "./fieldTypes";
import { roleLabel } from "../../../admin/setKinds";

/** A unit field's name with an icon for its type (a column with a role: its role). */
export function FieldBadge({ field }: { field: UnitField }) {
  const Icon = FIELD_TYPE_ICON[field.type];
  const role = roleLabel(field.name);
  return (
    <span
      className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-xs text-foreground"
      title={role !== field.name ? `${field.name}: ${role}` : `${field.name}: ${fieldTypeLabel(field.type)}`}
    >
      <Icon className="h-3 w-3 text-muted-foreground" />
      <span className="font-mono">{field.name}</span>
    </span>
  );
}
