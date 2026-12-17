import { useState } from "react";
import type { StudyResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { KIND_LABELS } from "../../../admin/studyKind";
import { useStudyQuery, useStudyUsersQuery, useUpdateStudyMutation } from "../../../admin/queries";
import { selectClass } from "@/components/ui/select-class";
import { Button } from "@/components/ui/button";
import { HelpButton } from "../../../help/HelpButton";

/**
 * Who the coders are, in Settings (contracts studyKind.ts): a team or a
 * crowd, fixed when the study was made, and the contact person coders see
 * where they need it. Saving applies it at once. (How coders join, the most
 * coders and a crowd's participant id are in the Coders page's setup.)
 */
export function WhoCodesSection({ client }: { client: ResearcherApi }) {
  const study = useStudyQuery(client).data;
  if (!study) return null;
  return <WhoCodesForm key={study.id} client={client} study={study} />;
}

function WhoCodesForm({ client, study }: { client: ResearcherApi; study: StudyResponse }) {
  const update = useUpdateStudyMutation(client);
  const [contactUserId, setContactUserId] = useState(study.contactUserId);
  const [showContact, setShowContact] = useState(study.showContact);
  const crowd = study.kind === "crowd";
  const dirty = contactUserId !== study.contactUserId || showContact !== study.showContact;
  const save = () =>
    update.mutate({
      id: study.id,
      body: {
        name: study.name,
        ...(contactUserId !== null && contactUserId !== study.contactUserId ? { contactUserId } : {}),
        ...(crowd ? { showContact } : {}),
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
