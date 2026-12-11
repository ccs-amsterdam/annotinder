import type { StudyManagerSnapshot } from "../../../studyManager/types";

/**
 * Who the coder is in this session, for the top of the user menu: the
 * address they signed in with, the participant id of their link, or
 * "Anonymous" (a link without one, and previews).
 */
export function coderIdentity({
  login,
  joinedBy,
  participantId,
}: Pick<StudyManagerSnapshot, "login" | "joinedBy" | "participantId">): string {
  if (login) return login;
  if (joinedBy === "participant_id" && participantId) return `Participant ${participantId}`;
  return "Anonymous";
}
