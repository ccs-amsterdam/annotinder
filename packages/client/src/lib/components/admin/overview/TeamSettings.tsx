import { useState } from "react";
import { Plus } from "lucide-react";
import type { StudyUser, StudyUserResponse, Role } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HelpButton } from "../../../help/HelpButton";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useMeQuery, useStudyUsersMutation, useStudyUsersQuery } from "../../../admin/queries";
import { RoleSelect, RolesHelp } from "./TeamRoles";
import { TeamMemberRow } from "./TeamMemberRow";
import { ConnectionSuggestions } from "../ConnectionSuggestions";

/** The list as written: who, with which role (and which disabled role to turn on again). */
function toWrite(list: StudyUserResponse[], restore?: string): StudyUser[] {
  return list.map((u) => ({
    email: u.email,
    role: u.role,
    ...(u.email === restore ? { restore: true as const } : {}),
  }));
}

/**
 * Who has access to the study, and with which role (docs/client.md §7): only
 * admins of the study see and change it. The list is saved as a whole; it
 * always keeps an admin. The logged-in researcher is marked "(you)"; with
 * access from elsewhere (the development login, which reaches every study
 * without user roles, or a role for their email domain), a line on top says so.
 */
export function TeamSettings({ client }: { client: ResearcherApi }) {
  const usersQuery = useStudyUsersQuery(client);
  const save = useStudyUsersMutation(client);
  const me = useMeQuery(client).data;

  if (usersQuery.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (usersQuery.isError)
    return (
      <p className="text-sm text-muted-foreground">Only admins of this study can see and change who has access.</p>
    );
  const users = usersQuery.data ?? [];
  const admins = users.filter((u) => u.role === "ADMIN").length;
  const update = (next: StudyUserResponse[], restore?: string) => save.mutate(toWrite(next, restore));
  const add = (email: string, role: Role, onAdded: () => void) => {
    const rest = users.filter((u) => u.email.toLowerCase() !== email);
    save.mutate([...toWrite(rest), { email, role }], { onSuccess: onAdded });
  };

  const myEmail = me?.email.toLowerCase();
  const listed = users.some((u) => u.email.toLowerCase() === myEmail);
  return (
    <div className="flex max-w-xl flex-col gap-3">
      <ul className="flex flex-col divide-y rounded-lg border">
        {me && !listed && (
          <li className="flex items-center gap-2 px-3 py-2 text-sm">
            <span className="min-w-0 flex-1 truncate">
              {me.email}
              <span className="ml-1.5 text-xs font-medium text-muted-foreground">(you)</span>
            </span>
            <span className="text-xs text-muted-foreground">
              Not on this list: your access comes from the development login, or a role for your email domain
            </span>
          </li>
        )}
        {users.map((u) => (
          <TeamMemberRow
            key={u.email}
            user={u}
            you={u.email.toLowerCase() === myEmail}
            lastAdmin={u.role === "ADMIN" && admins === 1}
            saving={save.isPending}
            onRestore={() => update(users, u.email)}
            onRole={(role) => update(users.map((x) => (x.email === u.email ? { ...x, role } : x)))}
            onRemove={() => update(users.filter((x) => x.email !== u.email))}
          />
        ))}
      </ul>
      <AddMemberForm client={client} taken={users.map((u) => u.email)} saving={save.isPending} onAdd={add} />
      {save.isError && <p className="text-sm text-destructive">{save.error.message}</p>}
    </div>
  );
}

/** Gives someone access by email address, with a role; people the user knows are suggested while typing. */
function AddMemberForm({
  client,
  taken,
  saving,
  onAdd,
}: {
  client: ResearcherApi;
  taken: readonly string[];
  saving: boolean;
  /** `email`: trimmed and lowercase; `onAdded` clears the form once saved. */
  onAdd: (email: string, role: Role, onAdded: () => void) => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("WRITE");
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const address = email.trim().toLowerCase();
        if (address) onAdd(address, role, () => setEmail(""));
      }}
    >
      <Input
        type="email"
        className="h-8 w-64 text-sm"
        placeholder="Email address"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <RoleSelect value={role} onChange={setRole} />
      <Button type="submit" size="sm" variant="outline" disabled={saving || !email.trim()}>
        <Plus className="h-3.5 w-3.5" /> Add
      </Button>
      <HelpButton label="About roles">
        <RolesHelp />
      </HelpButton>
      <div className="basis-full">
        <ConnectionSuggestions client={client} query={email} taken={taken} onPick={(p) => setEmail(p.email)} />
      </div>
    </form>
  );
}
