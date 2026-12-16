import type { ParticipantParam } from "@annotinder/contracts";
import { Input } from "@/components/ui/input";
import { withOptional } from "../../../design/itemSettings";
import { HelpButton } from "../../../help/HelpButton";

const fieldLabel = "flex flex-col gap-1 text-xs font-semibold";

/** A crowd's participant id: from which URL parameter, the pattern it must match (optional), and whether it is personal data. */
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
      <span className="flex items-center gap-1.5 text-xs">
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={param.personalData === true}
            onChange={(e) => onChange(withOptional(param, "personalData", e.target.checked || undefined))}
          />
          The participant id is personal data
        </label>
        <HelpButton label="About personal participant ids">
          Tick this if the ids tell who someone is (an email address, a student number). New coders then get a random
          pseudo-ID, and the participant id is shown only to who may see coders&apos; personal data. Coders who joined
          already keep their pseudo-ID.
        </HelpButton>
      </span>
    </div>
  );
}
