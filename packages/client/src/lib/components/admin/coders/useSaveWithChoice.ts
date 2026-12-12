import { useState } from "react";
import type { CoderChange, ExistingCoders } from "@annotinder/contracts";
import { errorText } from "../../../api/httpResearcherApi";
import { existingCodersQuestion } from "../../../admin/join";

/** The answer about coders who are in, as the save sends it: the choice, and with `block` what they are told. */
export interface CoderAnswer {
  existingCoders: ExistingCoders;
  blockMessage?: string;
}

/**
 * Saving a setting that may affect coders who are in: `save` tries without
 * an answer; when the server asks (409 `existing_coders_choice`),
 * `question` holds the change for the dialog, `answer` saves again with the
 * choice (and with `block` the message) and `cancel` drops it (nothing is saved).
 */
export function useSaveWithChoice<T>(send: (body: T, answer?: CoderAnswer) => Promise<unknown>, onSaved: () => void) {
  const [asked, setAsked] = useState<{ body: T; change: CoderChange } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(body: T, answer?: CoderAnswer) {
    setBusy(true);
    setError(null);
    try {
      await send(body, answer);
      setAsked(null);
      onSaved();
    } catch (e) {
      const change = existingCodersQuestion(e);
      if (change) setAsked({ body, change });
      else setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return {
    save: (body: T) => void run(body),
    /** Starts from a change that is known already (a stored one nobody answered). */
    ask: (body: T, change: CoderChange) => setAsked({ body, change }),
    answer: (choice: ExistingCoders, blockMessage?: string) =>
      asked &&
      void run(asked.body, { existingCoders: choice, ...(choice === "block" && blockMessage ? { blockMessage } : {}) }),
    cancel: () => {
      setAsked(null);
      setError(null);
    },
    question: asked?.change ?? null,
    /** What the question is about saving. */
    asking: asked?.body ?? null,
    busy,
    error,
  };
}
