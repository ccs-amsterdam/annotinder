import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { STUDY_TOPICS, StudyEventSchema, type StudyEvent, type StudyTopic } from "@annotinder/contracts";
import { ResearcherApiError, type ResearcherApi } from "../api/httpResearcherApi";
import { setPresence } from "./presence";
import { invalidateStudyTopics } from "./queries";

// Live updates (docs/client.md §7): the study's pages follow its event stream
// (`GET /study/:studyId/events`, Server-Sent Events) and ask again for what
// changed, whoever changed it. Read with `fetch`, not `EventSource`: the
// requests carry this client's headers like any other (`x-annotinder`, which
// the session cookie needs, or development mode's `x-dev-role`).

/** Waits before connecting again: the server's `retry:` hint, doubled per failure up to `MAX_RETRY_MS`. */
const RETRY_MS = 5000;
const MAX_RETRY_MS = 60_000;

export interface StreamEvent {
  event: string;
  data: string;
}

/**
 * The complete Server-Sent Events in `text` (comments left out), the last
 * `retry:` hint if any, and what is left: the start of an event still coming.
 */
export function parseEvents(text: string): { events: StreamEvent[]; retry?: number; rest: string } {
  const blocks = text.replace(/\r\n?/g, "\n").split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: StreamEvent[] = [];
  let retry: number | undefined;
  for (const block of blocks) {
    let event = "message";
    const data: string[] = [];
    for (const line of block.split("\n")) {
      const at = line.indexOf(":");
      if (at === 0) continue;
      const field = at < 0 ? line : line.slice(0, at);
      const value = at < 0 ? "" : line.slice(at + 1).replace(/^ /, "");
      if (field === "event") event = value;
      else if (field === "data") data.push(value);
      else if (field === "retry" && /^\d+$/.test(value)) retry = Number(value);
    }
    if (data.length > 0) events.push({ event, data: data.join("\n") });
  }
  return { events, retry, rest };
}

/** A `changed` or `presence` event's content, or null for anything else (types a later server may add). */
function studyEvent({ event, data }: StreamEvent): StudyEvent | null {
  if (event !== "changed" && event !== "presence") return null;
  try {
    const parsed = StudyEventSchema.safeParse(JSON.parse(data));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Reads an open stream to its end, telling `onEvent` its events; returns the server's `retry:` hint, if any. */
async function readStream(res: Response, onEvent: (event: StudyEvent) => void): Promise<number | undefined> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let retry: number | undefined;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return retry;
    const parsed = parseEvents(text + decoder.decode(value, { stream: true }));
    text = parsed.rest;
    retry = parsed.retry ?? retry;
    for (const event of parsed.events.map(studyEvent)) if (event) onEvent(event);
  }
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
  });

/**
 * Follows the study's events until `signal` aborts, connecting again when
 * the stream ends or fails (later and later while it keeps failing).
 * `onReconnect`: connected again, events may have been missed meanwhile.
 * Stops for good when the server refuses (no access, logged out).
 */
export async function followStudyEvents(
  client: Pick<ResearcherApi, "openStudyEvents">,
  {
    onEvent,
    onReconnect,
    signal,
  }: { onEvent: (event: StudyEvent) => void; onReconnect: () => void; signal: AbortSignal },
): Promise<void> {
  let retry = RETRY_MS;
  let failures = 0;
  for (let opened = 0; !signal.aborted;) {
    try {
      const res = await client.openStudyEvents(signal);
      if (opened++ > 0) onReconnect();
      failures = 0;
      retry = (await readStream(res, onEvent)) ?? retry;
    } catch (err) {
      if (signal.aborted) return;
      if (err instanceof ResearcherApiError && err.status < 500 && err.status !== 429) return;
      failures++;
    }
    await wait(Math.min(retry * 2 ** failures, MAX_RETRY_MS), signal);
  }
}

/**
 * The study's pages update by themselves: on each live update, the queries
 * that show what changed are asked again (queries.ts `invalidateStudyTopics`);
 * after a reconnect, all of the study's. Who else is present is kept for
 * `useStudyPresence` (presence.ts). Used once, by the study's pages
 * (StudyAdminView).
 */
export function useStudyEvents(client: ResearcherApi): void {
  const queryClient = useQueryClient();
  useEffect(() => {
    const stop = new AbortController();
    const studyId = client.studyId ?? 0;
    const refresh = (topics: StudyTopic[]) => void invalidateStudyTopics(queryClient, client.studyId, topics);
    void followStudyEvents(client, {
      onEvent: (event) => (event.type === "presence" ? setPresence(studyId, event.who) : refresh(event.what)),
      onReconnect: () => refresh([...STUDY_TOPICS]),
      signal: stop.signal,
    });
    return () => {
      stop.abort();
      setPresence(studyId, []);
    };
  }, [client, queryClient]);
}
