import type { ParticipantParam } from "@annotinder/contracts";
import { Input } from "@/components/ui/input";
import { withOptional } from "../../../design/itemSettings";

const fieldLabel = "flex flex-col gap-1 text-xs font-semibold";

/** A crowd's participant id: from which URL parameter, and the pattern it must match (optional). */
export function ParticipantParamFields({
  param,
  onChange,
}: {
  param: ParticipantParam;
  onChange: (param: ParticipantParam) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className={fieldLabel}>
        URL parameter
        <Input
          className="h-8 w-40 font-mono text-xs font-normal"
          value={param.param}
          onChange={(e) => onChange({ ...param, param: e.target.value })}
        />
      </label>
      <label className={fieldLabel}>
        Pattern (optional)
        <Input
          className="h-8 w-40 font-mono text-xs font-normal"
          placeholder="e.g. [0-9a-f]{24}"
          value={param.pattern ?? ""}
          onChange={(e) => onChange(withOptional(param, "pattern", e.target.value || undefined))}
        />
      </label>
    </div>
  );
}
