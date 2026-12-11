import { signsIn, type DeleteCoders } from "@annotinder/contracts";
import type { CoderNames } from "../../../admin/coderNames";

/** What a deletion is about: the request, and what the dialog says of it. */
export interface DeletionTarget {
  select: DeleteCoders;
  /** The coders, as researchers see them. */
  names: string[];
  /** A coder who signs in is deleted, who leaves the coder set too. */
  signedIn?: boolean;
  /** A coder who joined by the link is among them: the log keeps their participant ids, or only the hashes (a choice). */
  byLink?: boolean;
  /** The participant ids the researcher may see, to pass on to the panel. */
  participantIds?: string[];
}

/** The deletion of these coders (by id) or of the sessions in `select`, with what the dialog says of them. */
export function deletionTarget(select: DeleteCoders, coderIds: readonly string[], names: CoderNames): DeletionTarget {
  const ids = [...new Set(coderIds)];
  const coders = ids.map((id) => names.get(id));
  return {
    select,
    names: ids.map((id) => names.label(id)),
    signedIn: coders.some((c) => c !== undefined && signsIn(c.joinedBy)),
    byLink: coders.some((c) => c === undefined || !signsIn(c.joinedBy)),
    participantIds: coders.flatMap((c) => (c?.participantId ? [c.participantId] : [])),
  };
}

/**
 * The deletion of these sessions' coders, and of `withoutSessions` (coders
 * who sign in, without sessions). A coder who signs in goes by coder id:
 * they leave the coder set too, with all their sessions. A coder who joined
 * by the link goes by session id.
 */
export function sessionsTarget(
  sessions: readonly { id: number; coder: string }[],
  names: CoderNames,
  withoutSessions: readonly string[] = [],
): DeletionTarget {
  const signedIn = (id: string) => {
    const coder = names.get(id);
    return coder !== undefined && signsIn(coder.joinedBy);
  };
  const coders = [...new Set([...sessions.map((s) => s.coder).filter(signedIn), ...withoutSessions])];
  const sessionIds = sessions.filter((s) => !signedIn(s.coder)).map((s) => s.id);
  const select = { ...(coders.length ? { coders } : {}), ...(sessionIds.length ? { sessionIds } : {}) };
  return deletionTarget(select, [...sessions.map((s) => s.coder), ...withoutSessions], names);
}
