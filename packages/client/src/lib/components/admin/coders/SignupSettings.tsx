import { useState } from "react";
import type { CoderSignup, StudyResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useStudyQuery, useUpdateStudyMutation } from "../../../admin/queries";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import { Input } from "@/components/ui/input";

/**
 * Expert coders who register themselves (contracts coderSignup.ts): a live
 * study setting, for studies where coders get all units or units from a
 * shared queue. Saved with the study; it works right away.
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
    <section aria-label="Registering" className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <div className="flex items-start gap-1">
        <label className="flex cursor-pointer items-start gap-2">
          <input
            type="checkbox"
            checked={signup.open}
            onChange={(e) => change({ open: e.target.checked })}
            className="mt-0.5 h-4 w-4 rounded border-input text-primary focus:ring-primary"
          />
          Allow coders to register themselves
        </label>
        <InfoTip label="About registering">
          Anyone who signs in on the study&apos;s link becomes an expert coder, named after their login.
        </InfoTip>
      </div>
      {signup.open && <SignupLimits signup={signup} onChange={change} />}
      <div className="flex items-center gap-3">
        <Button size="sm" disabled={!dirty || update.isPending} onClick={save}>
          {update.isPending ? "Saving..." : "Save"}
        </Button>
        {update.isError && <span className="text-destructive">{update.error.message}</span>}
      </div>
    </section>
  );
}

/** Who may register: addresses at one domain, and at most how many coders. */
function SignupLimits({ signup, onChange }: { signup: CoderSignup; onChange: (next: Partial<CoderSignup>) => void }) {
  return (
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
  );
}
