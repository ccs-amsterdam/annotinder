import type { Invite } from "@annotinder/contracts";

/** Who codes in a few words (the button above the tree, and the tree's Start row). */
export function inviteSummary(invite: Invite | null): string {
  if (invite === null) return "not chosen yet";
  if (invite.mode === "coders") return "expert coders, signing in";
  const parts = ["crowd, one link"];
  if (invite.participantParam) parts.push(`participant id from ?${invite.participantParam.param}`);
  return parts.join(", ");
}
