import { coderLabel, type CoderResponse } from "@annotinder/contracts";

// Coders are known by a random id (docs/coder-identity.md §2); researchers
// work with names and email addresses. The client fetches the study's coders once (with their
// details where the researcher may see them: `listCoders`) and joins them to
// the ids where it shows coders, and translates what people type (a CSV's
// coder_set) to ids.

/** The study's coders by id, to show and look up. */
export interface CoderNames {
  /** Every coder of the study, in the order they were made. */
  all(): readonly CoderResponse[];
  /** The coder with this id, if the study has them. */
  get(id: string): CoderResponse | undefined;
  /** How researchers see a coder (`coderLabel`): name, email address, participant id or pseudonym; an unknown id as it is. */
  label(id: string): string;
  /**
   * The id of the coder a CSV's `coder_set` value names: an email address
   * (`coders.email`, ignoring case), else an exact id (a file downloaded
   * without the coders' details, uploaded again). Undefined: no such coder.
   */
  idOf(value: string): string | undefined;
}

/** `CoderNames` for these coders (`listCoders`, with or without details). */
export function coderNames(coders: readonly CoderResponse[]): CoderNames {
  const byId = new Map(coders.map((c) => [c.coder, c]));
  const emails = new Map(coders.flatMap((c) => (c.email ? [[c.email.toLowerCase(), c.coder] as const] : [])));
  return {
    all: () => coders,
    get: (id) => byId.get(id),
    label: (id) => {
      const found = byId.get(id);
      return found ? coderLabel(found) : id;
    },
    idOf: (value) => {
      const key = value.trim().toLowerCase();
      return emails.get(key) ?? (byId.has(value.trim()) ? value.trim() : undefined);
    },
  };
}
