import { Ban, CircleCheck, Layers, Pencil, Trash2, UserRoundPlus } from "lucide-react";
import { signsIn, type CoderResponse } from "@annotinder/contracts";
import { listActions, type ListAction } from "../../lists/listAction";

// What researchers do with coders (docs/client.md, "Lists"): one coder from
// their row's menu, or the selected coders from the bar above the table.

/** The dialogs about one coder. */
export type OneCoderDialog = "edit" | "give";
/** The dialogs about one or more coders. */
export type CodersDialog = "units" | "block" | "delete";

interface Handlers {
  onOne: (dialog: OneCoderDialog, coder: CoderResponse) => void;
  onMany: (dialog: CodersDialog, coders: CoderResponse[]) => void;
  /** Unblocking is at once; blocking asks for the message first. */
  onUnblock: (coders: CoderResponse[]) => void;
}

/**
 * A coder's menu: changing their name, email address (coders who sign in)
 * or pseudonym, giving the units of their set to other coders (`units`:
 * their units in the draft's set), changing how they get units (in a Mixed
 * study), blocking or unblocking them, and deleting them.
 */
export function coderActions(coder: CoderResponse, units: number, mixed: boolean, on: Handlers): ListAction[] {
  return listActions([
    { label: "Edit…", icon: Pencil, onSelect: () => on.onOne("edit", coder) },
    signsIn(coder.joinedBy) && {
      label: "Give units to other coders…",
      icon: UserRoundPlus,
      disabled: units === 0,
      onSelect: () => on.onOne("give", coder),
    },
    ...selectedActions([coder], mixed, on),
  ]);
}

/** The actions that work on several coders at once: the bar's for the selected coders. */
export function selectedActions(coders: CoderResponse[], mixed: boolean, on: Handlers): ListAction[] {
  const open = coders.filter((c) => c.blockedAt === null);
  const blocked = coders.filter((c) => c.blockedAt !== null);
  return listActions([
    mixed && { label: "Change how they get units…", icon: Layers, onSelect: () => on.onMany("units", coders) },
    open.length > 0 && { label: "Block…", icon: Ban, onSelect: () => on.onMany("block", open) },
    blocked.length > 0 && { label: "Unblock", icon: CircleCheck, onSelect: () => on.onUnblock(blocked) },
    { label: "Delete…", icon: Trash2, destructive: true, onSelect: () => on.onMany("delete", coders) },
  ]);
}
