import { useState } from "react";
import type { SelfSignUp, StudyResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { KIND_LABELS } from "../../../admin/studyKind";
import { useStudyQuery, useStudyUsersQuery, useUpdateStudyMutation } from "../../../admin/queries";
import { selectClass } from "@/components/ui/select-class";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HelpButton } from "../../../help/HelpButton";

/**
 * Who the coders are, in Settings (contracts studyKind.ts): a team or a
 * crowd, fixed when the study was made; a team's self sign-up; the most
 * coders; and the contact person coders see where they need it. Saving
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
  const [contactUserId, setContactUserId] = useState(study.contactUserId);
  const [showContact, setShowContact] = useState(study.showContact);
  const [signUp, setSignUp] = useState(study.selfSignUp);
  const crowd = study.kind === "crowd";
  const signUpChanged = JSON.stringify(signUp) !== JSON.stringify(study.selfSignUp);
  const contactChanged = contactUserId !== study.contactUserId || showContact !== study.showContact;
  const dirty = maxCoders !== study.maxCoders || contactChanged || signUpChanged;
  const save = () =>
    update.mutate({
      id: study.id,
      body: {
        name: study.name,
        maxCoders,
        ...(contactUserId !== null && contactUserId !== study.contactUserId ? { contactUserId } : {}),
        ...(crowd ? { showContact } : { selfSignUp: signUp }),
      },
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
      <ContactField client={client} value={contactUserId} onChange={setContactUserId} />
      {crowd && <ShowContactField value={showContact} onChange={setShowContact} />}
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

/** The contact person: one of the study's users, whose name and address coders see where they may need them; admins choose. */
function ContactField({
  client,
  value,
  onChange,
}: {
  client: ResearcherApi;
  value: number | null;
  onChange: (value: number) => void;
}) {
  const query = useStudyUsersQuery(client);
  const users = query.data ?? [];
  // Only the study's admins see its people (getStudyUsers)
  if (query.isError)
    return <p className="text-xs text-muted-foreground">The study&apos;s admins choose the contact person.</p>;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <label className="flex items-center gap-1.5">
        Contact person
        <select
          aria-label="Contact person"
          className={selectClass}
          value={value ?? ""}
          onChange={(e) => onChange(Number(e.target.value))}
        >
          {value === null && <option value="">none</option>}
          {users.map((u) => (
            <option key={u.userId} value={u.userId}>
              {u.name ? `${u.name} (${u.email})` : u.email}
            </option>
          ))}
        </select>
      </label>
      <HelpButton topic="coders-and-progress#the-contact-person" label="About the contact person">
        Coders see their name and address where they may need you: on the join screen, when their link was used on
        another device, and when the study is closed to them.
      </HelpButton>
    </div>
  );
}

/** A crowd's coders see the contact person only when this is on. */
function ShowContactField({ value, onChange }: { value: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex items-center gap-1.5 text-xs">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />
      Show the contact person to coders
    </label>
  );
}
