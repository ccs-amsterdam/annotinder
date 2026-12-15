import type { ParticipantParam } from "@annotinder/contracts";
import { Input } from "@/components/ui/input";
import { HelpButton } from "../../../help/HelpButton";
import { withOptional } from "../../../design/itemSettings";

const boxLabel = "flex items-center gap-2";
const fieldLabel = "flex flex-col gap-1 text-xs font-semibold";

/** A crowd's link, refined: it carries a participant id (null: none), from a URL parameter. */
export function ParticipantParamChoice({
  param,
  onChange,
}: {
  param: ParticipantParam | null;
  onChange: (param: ParticipantParam | null) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <label className={boxLabel}>
        <input
          type="checkbox"
          checked={param !== null}
          onChange={(e) => onChange(e.target.checked ? { param: "participant_id" } : null)}
        />
        The link carries a participant id
        <HelpButton topic="online-panels" label="Help: online panels" />
      </label>
      {param && <ParticipantParamFields param={param} onChange={onChange} />}
    </div>
  );
}

/** The participant id: from which URL parameter, its pattern, and whether a link needs it. */
function ParticipantParamFields({
  param,
  onChange,
}: {
  param: ParticipantParam;
  onChange: (param: ParticipantParam) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3 pl-6">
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
      <label className="flex items-center gap-2 pb-2 text-xs">
        <input
          type="checkbox"
          checked={param.optional !== true}
          onChange={(e) => onChange(withOptional(param, "optional", e.target.checked ? undefined : true))}
        />
        Required
      </label>
      <HelpButton label="About participant ids">
        The panel&apos;s id of the participant: <span className="font-mono">$session.participant_id</span> (use it in a
        panel&apos;s return link). It finds a returning coder; the coder has a random id of their own (the{" "}
        <span className="font-mono">coder</span> column of the results), and the participant id is personal data, in a
        download only if you choose so. Required: a link without it, or with a value not matching the pattern,
        doesn&apos;t start. Not required: a link without it starts a new coder.
      </HelpButton>
    </div>
  );
}
