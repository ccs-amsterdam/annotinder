import { useEffect, useRef } from "react";
import { resolveLayout, type AnyVariableType, type DisplayEntry, type ResolvedLayout } from "@annotinder/contracts";

/** A question's layout (contracts `resolveLayout`): the same for every coder. */
export function useAnswerLayout(variable: AnyVariableType): ResolvedLayout {
  return resolveLayout(variable);
}

/**
 * Sends how the coder's screen looks (docs/client.md §4 "Display") when it
 * starts and when it changes; the server records it with a timestamp. Null:
 * not yet (the session isn't loaded).
 */
export function useDisplayLog(send: ((entry: DisplayEntry) => Promise<void>) | undefined, entry: DisplayEntry | null) {
  const sent = useRef<DisplayEntry | null>(null);
  const key = entry ? JSON.stringify(entry) : null;
  useEffect(() => {
    if (!send || !entry || key === JSON.stringify(sent.current)) return;
    const previous = sent.current;
    sent.current = entry;
    void send(entry).catch(() => {
      // Not recorded (offline): tried again with the next change
      sent.current = previous;
    });
    // The entry by its content
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, send]);
}
