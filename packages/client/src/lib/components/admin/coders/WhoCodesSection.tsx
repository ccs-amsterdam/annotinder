import { useState } from "react";
import type { StudyResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { KIND_LABELS } from "../../../admin/studyKind";
import { useStudyQuery, useUpdateStudyMutation } from "../../../admin/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HelpButton } from "../../../help/HelpButton";

/**
 * Who the coders are, in Settings (contracts studyKind.ts): a team or a
 * crowd, fixed when the study was made; the most coders; and the contact
 * address coders see where they need it. Saving applies them at once. (A
 * crowd's participant id is on the Coders page.)
 */
export function WhoCodesSection({ client }: { client: ResearcherApi }) {
  const study = useStudyQuery(client).data;
  if (!study) return null;
  return <WhoCodesForm key={study.id} client={client} study={study} />;
}

function WhoCodesForm({ client, study }: { client: ResearcherApi; study: StudyResponse }) {
  const update = useUpdateStudyMutation(client);
  const [maxCoders, setMaxCoders] = useState(study.maxCoders);
  const [contactEmail, setContactEmail] = useState(study.contactEmail ?? "");
  const crowd = study.kind === "crowd";
  const contact = contactEmail.trim() || null;
  const dirty = maxCoders !== study.maxCoders || contact !== study.contactEmail;
  const save = () => update.mutate({ id: study.id, body: { name: study.name, maxCoders, contactEmail: contact } });
  return (
    <section data-guide="who-codes" className="flex flex-col gap-3 text-sm">
      <p>
        <span className="font-medium">Coders: {KIND_LABELS[study.kind].label.toLowerCase()}.</span>{" "}
        <span className="text-muted-foreground">
          {KIND_LABELS[study.kind].text} This is fixed when the study is made: to change it, copy the study in the
          studies list.
        </span>
      </p>
      <MaxCodersField crowd={crowd} value={maxCoders} onChange={setMaxCoders} />
      <ContactEmailField value={contactEmail} onChange={setContactEmail} />
      {update.isError && <p className="text-xs text-destructive">{update.error.message}</p>}
      <div>
        <Button size="sm" disabled={!dirty || update.isPending} onClick={save}>
          Save
        </Button>
      </div>
    </section>
  );
}

/** The most coders: of a team, coders who sign in; of a crowd, coders (then the link says the study is full). */
function MaxCodersField({
  crowd,
  value,
  onChange,
}: {
  crowd: boolean;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  return (
    <label className="flex items-center gap-1.5 text-xs">
      At most
      <Input
        type="number"
        min={1}
        aria-label="Most coders"
        className="h-8 w-24 text-xs"
        placeholder="no limit"
        value={value ?? ""}
        onChange={(e) => onChange(Number(e.target.value) > 0 ? Number(e.target.value) : null)}
      />
      {crowd ? "coders" : "coders who sign in"}
      <HelpButton label="About the most coders">
        {crowd
          ? "The study takes at most this many coders (the sample size); then the link says the study is full."
          : "You can add at most this many coders."}
      </HelpButton>
    </label>
  );
}

/** The address coders can write to: shown where they need it (a link used on another device, a study closed to them). */
function ContactEmailField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <label className="flex items-center gap-1.5">
        Contact email address
        <Input
          type="email"
          className="h-8 w-64 text-xs"
          placeholder="none"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      <HelpButton label="About the contact email address">
        Coders see it where they may need you: when their link was used on another device, and when the study is closed
        to them (paused, their time is up, blocked, screened out).
      </HelpButton>
    </div>
  );
}
