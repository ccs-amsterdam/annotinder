import type { CoderSignup, ParticipantParam } from "@annotinder/contracts";
import { InfoTip } from "@/components/ui/info-tip";
import { Input } from "@/components/ui/input";
import { HelpButton } from "../../../help/HelpButton";
import { withOptional } from "../../../design/itemSettings";
import type { LinkSettings } from "./joinDraft";

const boxLabel = "flex items-center gap-2";
const fieldLabel = "flex flex-col gap-1 text-xs font-semibold";

/** Signing in, refined: anyone with the link can sign up, and then who (an email domain, at most N coders). */
export function SignupFields({ signup, onChange }: { signup: CoderSignup; onChange: (signup: CoderSignup) => void }) {
  const change = (next: Partial<CoderSignup>) => onChange({ ...signup, ...next });
  return (
    <div className="flex flex-col gap-2">
      <label className={boxLabel}>
        <input type="checkbox" checked={signup.open} onChange={(e) => change({ open: e.target.checked })} />
        Anyone with the link can sign up
        <InfoTip label="About signing up">
          Anyone who signs in on the study&apos;s link becomes a coder, named after their login.
        </InfoTip>
      </label>
      {signup.open && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pl-6 text-xs">
          <label className="flex items-center gap-1.5">
            Only addresses at
            <Input
              aria-label="Email domain"
              placeholder="any domain"
              value={signup.emailDomain ?? ""}
              onChange={(e) => change({ emailDomain: e.target.value.trim().toLowerCase() || null })}
              className="h-8 w-40 text-xs"
            />
          </label>
          <label className="flex items-center gap-1.5">
            At most
            <Input
              type="number"
              aria-label="Most coders who sign up"
              placeholder="no limit"
              min={1}
              value={signup.maxCoders ?? ""}
              onChange={(e) => change({ maxCoders: Number(e.target.value) > 0 ? Number(e.target.value) : null })}
              className="h-8 w-24 text-xs"
            />
            coders
          </label>
        </div>
      )}
    </div>
  );
}

/** Joining by a link, refined: the link carries a participant id, and takes at most N coders. */
export function LinkFields({ link, onChange }: { link: LinkSettings; onChange: (link: LinkSettings) => void }) {
  const param = link.participantParam;
  return (
    <div className="flex flex-col gap-2">
      <label className={boxLabel}>
        <input
          type="checkbox"
          checked={param !== undefined}
          onChange={(e) =>
            onChange(withOptional(link, "participantParam", e.target.checked ? { param: "participant_id" } : undefined))
          }
        />
        The link carries a participant id
        <HelpButton topic="online-panels" label="Help: online panels" />
      </label>
      {param && (
        <ParticipantParamFields
          param={param}
          onChange={(participantParam) => onChange({ ...link, participantParam })}
        />
      )}
      <label className="flex items-center gap-1.5 text-xs">
        At most
        <Input
          type="number"
          min={1}
          aria-label="Most coders by the link"
          className="h-8 w-24 text-xs"
          placeholder="no limit"
          value={link.maxCoders ?? ""}
          onChange={(e) =>
            onChange(withOptional(link, "maxCoders", Number(e.target.value) > 0 ? Number(e.target.value) : undefined))
          }
        />
        coders
        <InfoTip label="About the most coders">The link takes at most this many coders (the sample size).</InfoTip>
      </label>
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
      <InfoTip label="About participant ids">
        The panel&apos;s id of the participant: <span className="font-mono">$session.participant_id</span> (use it in a
        panel&apos;s return link). It finds a returning coder; the coder has a random id of their own (the{" "}
        <span className="font-mono">coder</span> column of the results), and the participant id is personal data, in a
        download only if you choose so. Required: a link without it, or with a value not matching the pattern,
        doesn&apos;t start. Not required: a link without it starts a new coder.
      </InfoTip>
    </div>
  );
}
