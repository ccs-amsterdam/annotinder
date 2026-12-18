import { RotateCcw, Trash2 } from "lucide-react";
import type { Role, StudyUserResponse } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { useConfirm } from "../../../hooks/useConfirm";
import { RoleSelect } from "./TeamRoles";

/** One person with access to the study: who, their state, their role, and buttons to restore or remove them. */
export function TeamMemberRow({
  user,
  you = false,
  lastAdmin,
  saving,
  onRestore,
  onRole,
  onRemove,
}: {
  user: StudyUserResponse;
  /** The logged-in researcher: marked "(you)". */
  you?: boolean;
  /** The study's only admin: their role can't change, nor can they be removed. */
  lastAdmin: boolean;
  saving: boolean;
  onRestore: () => void;
  onRole: (role: Role) => void;
  onRemove: () => void;
}) {
  const confirm = useConfirm();
  const restore = async () => {
    const yes = await confirm({
      title: `Turn ${user.email}'s role on again?`,
      text: "Only if you're sure this address is still theirs.",
      confirmLabel: "Restore",
    });
    if (yes) onRestore();
  };
  const remove = async () => {
    const yes = await confirm({
      title: `Remove ${user.email}'s access to this study?`,
      confirmLabel: "Remove",
      destructive: true,
    });
    if (yes) onRemove();
  };

  return (
    <li className="flex items-center gap-2 px-3 py-2 text-sm">
      <span className="min-w-0 flex-1 truncate">
        <MemberName user={user} />
        {you && <span className="ml-1.5 text-xs font-medium text-muted-foreground">(you)</span>}
        <MemberState user={user} />
      </span>
      {user.disabled && (
        <Button variant="outline" size="xs" disabled={saving} onClick={restore}>
          <RotateCcw className="h-3 w-3" /> Restore
        </Button>
      )}
      <RoleSelect
        aria-label={`Role of ${user.email}`}
        value={user.role}
        disabled={saving || lastAdmin}
        title={lastAdmin ? "A study needs at least one admin" : undefined}
        onChange={onRole}
      />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Remove ${user.email}`}
        disabled={saving || lastAdmin}
        onClick={remove}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </li>
  );
}

/** The person's name and email address, or just the address. */
function MemberName({ user }: { user: StudyUserResponse }) {
  if (!user.name) return user.email;
  return (
    <>
      {user.name} <span className="text-muted-foreground">{user.email}</span>
    </>
  );
}

/** A note when the person hasn't logged in yet, or their role is turned off. */
function MemberState({ user }: { user: StudyUserResponse }) {
  if (user.pending && !user.disabled)
    return (
      <span
        className="ml-1.5 text-xs text-muted-foreground"
        title="Not logged in yet: their first login with this email address gives them access"
      >
        not logged in yet
      </span>
    );
  if (!user.disabled) return null;
  return (
    <span
      className="ml-1.5 text-xs text-amber-700"
      title={
        user.pending
          ? "Added more than 3 months ago and never logged in: their access here lapsed"
          : "Back after a year away without a second factor: their role here was turned off"
      }
    >
      {user.pending ? "not claimed in time" : "role turned off"}
    </span>
  );
}
