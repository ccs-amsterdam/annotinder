import { Ban, CircleCheck, History, Link, Pencil, Trash2, UserRoundPlus } from "lucide-react";
import { signsIn, type CoderResponse } from "@annotinder/contracts";
import { listActions, type ListAction } from "../../lists/listAction";

// What researchers do with coders (docs/client.md, "Lists"): one coder from
// their row's menu, or the selected coders from the bar above the table.

/** The dialogs about one coder (`sessions`: the list of their sessions; `claim`: their claim link). */
export type OneCoderDialog = "edit" | "give" | "sessions" | "claim";
/** The dialogs about one or more coders (`maxUnits`: a team's "Set a custom max"). */
export type CodersDialog = "block" | "delete" | "maxUnits";

interface Handlers {
  onOne: (dialog: OneCoderDialog, coder: CoderResponse) => void;
  onMany: (dialog: CodersDialog, coders: CoderResponse[]) => void;
  /** Unblocking is at once; blocking asks for the message first. */
  onUnblock: (coders: CoderResponse[]) => void;
}

/**
 * A coder's menu: changing their name, email address (coders who sign in)
 * or pseudo-ID, their sessions (none yet: off), a claim link (a team's
 * coder not linked to an account, as far as the researcher sees),
 * giving the units of their set to other coders (`units`:
 * their units in the draft's set), the page's own (`more`), blocking or
 * unblocking them, and deleting them.
 */
export function coderActions(coder: CoderResponse, units: number, on: Handlers, more: ListAction[] = []): ListAction[] {
  return listActions([
    { label: "Edit…", icon: Pencil, onSelect: () => on.onOne("edit", coder) },
    {
      label: "Sessions…",
      icon: History,
      disabled: coder.sessions === 0,
      onSelect: () => on.onOne("sessions", coder),
    },
    (coder.account === "address" || coder.account === "none") && {
      label: "Copy claim link…",
      icon: Link,
      onSelect: () => on.onOne("claim", coder),
    },
    signsIn(coder.joinedBy) && {
      label: "Give units to other coders…",
      icon: UserRoundPlus,
      disabled: units === 0,
      onSelect: () => on.onOne("give", coder),
    },
    ...selectedActions([coder], on, more),
  ]);
}

/** The actions that work on several coders at once: the bar's for the selected coders; `more`: the page's own, first. */
export function selectedActions(coders: CoderResponse[], on: Handlers, more: ListAction[] = []): ListAction[] {
  const open = coders.filter((c) => c.blockedAt === null);
  const blocked = coders.filter((c) => c.blockedAt !== null);
  return listActions([
    ...more,
    open.length > 0 && { label: "Block…", icon: Ban, onSelect: () => on.onMany("block", open) },
    blocked.length > 0 && { label: "Unblock", icon: CircleCheck, onSelect: () => on.onUnblock(blocked) },
    { label: "Delete…", icon: Trash2, destructive: true, onSelect: () => on.onMany("delete", coders) },
  ]);
}
