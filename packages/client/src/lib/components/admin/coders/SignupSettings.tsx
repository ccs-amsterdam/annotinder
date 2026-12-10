import { useState } from "react";
import {
  DEFAULT_IDLE_HOURS,
  MAX_IDLE_HOURS,
  handsOutSets,
  type CoderSignup,
  type StudyResponse,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useStudyQuery, useUpdateStudyMutation } from "../../../admin/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Expert coders who sign themselves up, and coder sets handed out as
 * coders come (contracts coderSignup.ts): a live study setting, on the
 * Coders tab. Saved with the study; coders get it right away.
 */
export function SignupSettings({ client }: { client: ResearcherApi }) {
  const study = useStudyQuery(client).data;
  if (!study) return null;
  return <SignupForm key={JSON.stringify(study.coderSignup)} client={client} study={study} />;
}

function SignupForm({ client, study }: { client: ResearcherApi; study: StudyResponse }) {
  const update = useUpdateStudyMutation(client);
  const [signup, setSignup] = useState<CoderSignup>(study.coderSignup);
  const change = (next: Partial<CoderSignup>) => setSignup((s) => ({ ...s, ...next }));
  const dirty = JSON.stringify(signup) !== JSON.stringify(study.coderSignup);
  const save = () => update.mutate({ id: study.id, body: { name: study.name, coderSignup: signup } });

  return (
    <section aria-label="Sign-up and more sets" className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <SignupFields signup={signup} onChange={change} />
      <Check
        checked={signup.moreSets}
        onChange={(moreSets) => change({ moreSets })}
        label="Offer another coder set when coders finish"
        info="Coders who finished their sets can code the next set nobody has."
      />
      {handsOutSets(signup) && <IdleHours signup={signup} onChange={change} />}
      <div className="flex items-center gap-3">
        <Button size="sm" disabled={!dirty || update.isPending} onClick={save}>
          {update.isPending ? "Saving..." : "Save"}
        </Button>
        {update.isError && <span className="text-destructive">{update.error.message}</span>}
      </div>
    </section>
  );
}

/** Sign-up on or off, with the domain and maximum when on. */
function SignupFields({ signup, onChange }: { signup: CoderSignup; onChange: (next: Partial<CoderSignup>) => void }) {
  return (
    <>
      <Check
        checked={signup.open}
        onChange={(open) => onChange({ open })}
        label="Let coders sign themselves up"
        info="Anyone who signs in on the study's link becomes an expert coder and gets the next coder set nobody has."
      />
      {signup.open && (
        <div className="ml-6 flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className="flex items-center gap-1.5">
            Only addresses at
            <Input
              aria-label="Email domain"
              placeholder="any domain"
              value={signup.emailDomain ?? ""}
              onChange={(e) => onChange({ emailDomain: e.target.value.trim().toLowerCase() || null })}
              className="h-8 w-40"
            />
          </label>
          <label className="flex items-center gap-1.5">
            At most
            <Input
              type="number"
              aria-label="Most coders"
              placeholder="no limit"
              min={1}
              value={signup.maxCoders ?? ""}
              onChange={(e) => onChange({ maxCoders: Number(e.target.value) > 0 ? Number(e.target.value) : null })}
              className="h-8 w-24"
            />
            coders
          </label>
        </div>
      )}
    </>
  );
}

/** Whether a set its coder didn't start comes back, and after how many hours (off by default). */
function IdleHours({ signup, onChange }: { signup: CoderSignup; onChange: (next: Partial<CoderSignup>) => void }) {
  const on = signup.idleHours !== null;
  return (
    <div className="flex flex-col gap-2">
      <Check
        checked={on}
        onChange={(checked) => onChange({ idleHours: checked ? DEFAULT_IDLE_HOURS : null })}
        label="Give back sets coders don't start"
        info="A set its coder hasn't started goes back to the sets without a coder, for the next coder."
      />
      {on && (
        <label className="ml-6 flex flex-wrap items-center gap-1.5">
          After
          <Input
            type="number"
            aria-label="Hours"
            min={1}
            max={MAX_IDLE_HOURS}
            value={signup.idleHours ?? DEFAULT_IDLE_HOURS}
            onChange={(e) =>
              onChange({ idleHours: Math.min(MAX_IDLE_HOURS, Math.max(1, Number(e.target.value) || 1)) })
            }
            className="h-8 w-20"
          />
          hours without activity
        </label>
      )}
    </div>
  );
}

function Check({
  checked,
  onChange,
  label,
  info,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  info: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-2">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 rounded border-input text-primary focus:ring-primary"
      />
      <span>
        {label}
        <span className="block text-xs text-muted-foreground">{info}</span>
      </span>
    </label>
  );
}
