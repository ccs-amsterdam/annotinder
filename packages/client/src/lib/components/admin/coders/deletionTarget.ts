import type { DeleteCoders } from "@annotinder/contracts";
import type { CoderNames } from "../../../admin/coderNames";

/** What a deletion is about: the request, and what the dialog says of it. */
export interface DeletionTarget {
  select: DeleteCoders;
  /** The coders, as researchers see them. */
  names: string[];
  /** An expert coder is deleted, who leaves the coder set too. */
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
