import { useState } from "react";
import type { CrowdSettings } from "@annotinder/contracts";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { HelpButton } from "../../../help/HelpButton";
import { withOptional } from "../../../design/itemSettings";

const labelClass = "flex flex-col gap-1 text-xs font-semibold";

/**
 * A crowd's settings (the study's `crowd`, live): an optional participant
 * id from a URL parameter, and the most coders the link starts. Edited
 * here, saved with Save.
 */
export function CrowdSettingsForm({
  crowd: saved,
  busy,
  onSave,
}: {
  crowd: CrowdSettings;
  busy: boolean;
  onSave: (crowd: CrowdSettings) => void;
}) {
  const [crowd, setCrowd] = useState(saved);
  const set = <K extends keyof CrowdSettings>(key: K, value: CrowdSettings[K] | undefined) =>
    setCrowd(withOptional(crowd, key, value));
  const changed = JSON.stringify(crowd) !== JSON.stringify(saved);
  return (
    <section className="flex flex-col gap-3 rounded-lg border border-border p-3">
      <ParticipantParam crowd={crowd} set={set} />
      <label className="flex items-center gap-2 text-xs font-semibold">
        Max. nr of coders
        <Input
          type="number"
          min={1}
          className="h-8 w-24 text-xs font-normal"
          placeholder="no limit"
          value={crowd.maxCoders ?? ""}
          onChange={(e) => set("maxCoders", e.target.value === "" ? undefined : Math.max(1, Number(e.target.value)))}
        />
        <InfoTip label="About the most coders">The link starts at most this many sessions (the sample size).</InfoTip>
      </label>
      {changed && (
        <div className="flex gap-2">
          <Button type="button" size="sm" disabled={busy} onClick={() => onSave(crowd)}>
            Save
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => setCrowd(saved)}>
            Cancel
          </Button>
        </div>
      )}
    </section>
  );
}

type Setter = <K extends keyof CrowdSettings>(key: K, value: CrowdSettings[K] | undefined) => void;

/** The participant id: from which URL parameter, its pattern, and whether a link needs it. */
function ParticipantParam({ crowd, set }: { crowd: CrowdSettings; set: Setter }) {
  const param = crowd.participantParam;
  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center gap-2 text-xs font-semibold">
        <input
          type="checkbox"
          checked={param !== undefined}
          onChange={(e) => set("participantParam", e.target.checked ? { param: "participant_id" } : undefined)}
        />
        Participant id from a URL parameter
        <HelpButton topic="online-panels" label="Help: online panels" />
      </label>
      {param && (
        <div className="flex flex-wrap items-end gap-3 pl-6">
          <label className={labelClass}>
            URL parameter
            <Input
              className="h-8 w-44 font-mono text-xs font-normal"
              value={param.param}
              onChange={(e) => set("participantParam", { ...param, param: e.target.value })}
            />
          </label>
          <label className={labelClass}>
            Pattern (optional)
            <Input
              className="h-8 w-44 font-mono text-xs font-normal"
              placeholder="e.g. [0-9a-f]{24}"
              value={param.pattern ?? ""}
              onChange={(e) => set("participantParam", withOptional(param, "pattern", e.target.value || undefined))}
            />
          </label>
          <label className="flex items-center gap-2 pb-2 text-xs">
            <input
              type="checkbox"
              checked={param.optional !== true}
              onChange={(e) =>
                set("participantParam", withOptional(param, "optional", e.target.checked ? undefined : true))
              }
            />
            Required
          </label>
          <InfoTip label="About participant ids">
            The panel&apos;s id of the participant: <span className="font-mono">$session.participant_id</span> (use it
            in a panel&apos;s return link). It finds a returning coder; the coder has a random id of their own (the{" "}
            <span className="font-mono">coder</span> column of the results), and the participant id is personal data, in
            a download only if you choose so. Required: a link without it, or with a value not matching the pattern,
            doesn&apos;t start. Not required: a link without it starts a new coder.
          </InfoTip>
        </div>
      )}
    </div>
  );
}
