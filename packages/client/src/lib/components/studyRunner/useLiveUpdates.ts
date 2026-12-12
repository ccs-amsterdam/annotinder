import { useEffect, useState } from "react";
import { CoderEventSchema, type CoderEvent } from "@annotinder/contracts";
import { followEvents } from "../../api/eventStream";
import { CoderApiError, type CoderApi } from "../../api/httpCoderApi";
import type { StudyManager } from "../../studyManager/StudyManager";
import type { StudyManagerSnapshot } from "../../studyManager/types";

// Live updates on the coding screen (docs/client.md §2): the session's event
// stream (`GET /events`, Server-Sent Events; api/eventStream.ts). An event
// names what changed; the manager asks the server again (`liveUpdate`).

/** An event's content by its name, or null for one this client doesn't know (types a later server may add). */
export function coderEvent(event: string, value: unknown): CoderEvent | null {
  const parsed = CoderEventSchema.safeParse(value);
  return parsed.success && parsed.data.type === event ? parsed.data : null;
}

/**
 * No stream for good: the session or the link is gone. A full server (503
 * `streams_full`) or a failure: tried again later. (A blocked coder keeps
 * the stream, to hear of an unblock.)
 */
const refused = (err: unknown) => err instanceof CoderApiError && (err.status === 401 || err.status === 404);

/**
 * Follows the session's live updates once it was loaded, until the coder
 * quits (`snapshot`), unless `enabled` is false (a preview). Each event,
 * and connecting again after a gap, refreshes the session
 * (`StudyManager.liveUpdate`). Returns whether the stream is open: while it
 * isn't, the end screen checks for new units now and then
 * (`useNewUnitsCheck`).
 */
export function useLiveUpdates(
  manager: StudyManager,
  coderApi: CoderApi,
  snapshot: Pick<StudyManagerSnapshot, "phase" | "quit">,
  enabled: boolean,
): boolean {
  const { phase, quit } = snapshot;
  // Loaded once: a reload (after a change) keeps the stream
  const shown = phase !== "loading" && phase !== "error";
  const [loaded, setLoaded] = useState(shown);
  if (shown && !loaded) setLoaded(true);
  const [open, setOpen] = useState(false);
  const active = enabled && loaded && !quit;
  useEffect(() => {
    if (!active || !coderApi.openEvents) return;
    const stop = new AbortController();
    void followEvents((signal) => coderApi.openEvents!(signal), {
      parse: coderEvent,
      onEvent: (event) => void manager.liveUpdate(event.type),
      onReconnect: () => void manager.liveUpdate("reconnected"),
      onOpen: setOpen,
      refused,
      signal: stop.signal,
    });
    return () => {
      stop.abort();
      setOpen(false);
    };
  }, [manager, coderApi, active]);
  return open;
}
