import type { DeleteCoders } from "@annotinder/contracts";
import type { CoderNames } from "../../../admin/coderNames";

/** What a deletion is about: the request, and what the dialog says of it. */
export interface DeletionTarget {
  select: DeleteCoders;
  /** The coders, as researchers see them. */
  names: string[];
  /** An expert coder is deleted: their coder sets stay, without a coder. */
  expert?: boolean;
  /** A crowd's coder is among them: the log keeps their participant ids, or only the hashes (a choice). */
  crowd?: boolean;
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
    expert: coders.some((c) => c?.kind === "expert"),
    crowd: coders.some((c) => c === undefined || c.kind === "crowd"),
    participantIds: coders.flatMap((c) => (c?.participantId ? [c.participantId] : [])),
  };
}

/**
 * The deletion of these sessions' coders, and of `experts` (expert coders
 * without sessions). An expert coder goes by coder id: they leave the coder
 * set too, with all their sessions. A crowd's coder goes by session id.
 */
export function sessionsTarget(
  sessions: readonly { id: number; coder: string }[],
  names: CoderNames,
  experts: readonly string[] = [],
): DeletionTarget {
  const isExpert = (id: string) => names.get(id)?.kind === "expert";
  const coders = [...new Set([...sessions.map((s) => s.coder).filter(isExpert), ...experts])];
  const sessionIds = sessions.filter((s) => !isExpert(s.coder)).map((s) => s.id);
  const select = { ...(coders.length ? { coders } : {}), ...(sessionIds.length ? { sessionIds } : {}) };
  return deletionTarget(select, [...sessions.map((s) => s.coder), ...experts], names);
}
