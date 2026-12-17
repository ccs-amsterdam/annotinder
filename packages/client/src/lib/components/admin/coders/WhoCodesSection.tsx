import { useState } from "react";
import type { SelfSignUp, StudyResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { KIND_LABELS } from "../../../admin/studyKind";
import { useStudyQuery, useUpdateStudyMutation } from "../../../admin/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HelpButton } from "../../../help/HelpButton";

/**
 * Who the coders are, in Settings (contracts studyKind.ts): a team or a
 * crowd, fixed when the study was made; a team's self sign-up; the most
 * coders; and the contact address coders see where they need it. Saving
 * applies them at once. (A crowd's participant id is on the Coders page.)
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
  const [signUp, setSignUp] = useState(study.selfSignUp);
  const crowd = study.kind === "crowd";
  const contact = contactEmail.trim() || null;
  const signUpChanged = JSON.stringify(signUp) !== JSON.stringify(study.selfSignUp);
  const dirty = maxCoders !== study.maxCoders || contact !== study.contactEmail || signUpChanged;
  const save = () =>
    update.mutate({
      id: study.id,
      body: { name: study.name, maxCoders, contactEmail: contact, ...(crowd ? {} : { selfSignUp: signUp }) },
    });
  return (
    <section data-guide="who-codes" className="flex flex-col gap-3 text-sm">
      <p>
        <span className="font-medium">Coders: {KIND_LABELS[study.kind].label.toLowerCase()}.</span>{" "}
        <span className="text-muted-foreground">
          {KIND_LABELS[study.kind].text} This is fixed when the study is made: to change it, copy the study in the
          studies list.
        </span>
      </p>
      {!crowd && <SelfSignUpField value={signUp} onChange={setSignUp} />}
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

/** A team's self sign-up: anyone who signs in on the study's link joins, optionally only with an address at a domain. */
function SelfSignUpField({
  value,
  onChange,
}: {
  value: SelfSignUp | null;
  onChange: (value: SelfSignUp | null) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <label className="flex items-center gap-1.5">
        <input
          type="checkbox"
          checked={value !== null}
          onChange={(e) => onChange(e.target.checked ? { emailDomain: null } : null)}
        />
        Anyone with the link can join
      </label>
      {value !== null && (
        <label className="flex items-center gap-1.5">
          with an email address at
          <Input
            aria-label="Email domain"
            className="h-8 w-40 text-xs"
            placeholder="any domain"
            value={value.emailDomain ?? ""}
            onChange={(e) => onChange({ emailDomain: e.target.value.trim() || null })}
          />
        </label>
      )}
      <HelpButton label="About joining with the link">
        Whoever signs in on the study&apos;s link and isn&apos;t a coder yet becomes one, with the address they sign in
        with. Units divided automatically: they start at once. Units you assign: they wait until you give them units.
        They count toward the most coders.
      </HelpButton>
    </div>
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
          : "At most this many coders, added by you or joined with the link."}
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
