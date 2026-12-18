import { useState } from "react";
import type { StudyResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useStudyUsersQuery, useUpdateStudyMutation } from "../../../admin/queries";
import { selectClass } from "@/components/ui/select-class";
import { Button } from "@/components/ui/button";
import { HelpButton } from "../../../help/HelpButton";

/**
 * The contact person, in Settings › Access (docs/coder-identity.md §2): one
 * of the study's users, whose name and address coders see where they need
 * them (a team's always; a crowd's only when shown). Saving applies it at
 * once.
 */
export function ContactSection({ client, study }: { client: ResearcherApi; study: StudyResponse }) {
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
    <section className="flex flex-col gap-3 text-sm">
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
