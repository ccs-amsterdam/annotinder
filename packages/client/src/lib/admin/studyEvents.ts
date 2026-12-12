import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { STUDY_TOPICS, StudyEventSchema, type StudyEvent, type StudyTopic } from "@annotinder/contracts";
import { followEvents } from "../api/eventStream";
import { ResearcherApiError, type ResearcherApi } from "../api/httpResearcherApi";
import { setPresence } from "./presence";
import { invalidateStudyTopics } from "./queries";

// Live updates (docs/client.md §7): the study's pages follow its event stream
// (`GET /study/:studyId/events`, Server-Sent Events; api/eventStream.ts) and
// ask again for what changed, whoever changed it.

/** A `changed` or `presence` event's content, or null for anything else (types a later server may add). */
function studyEvent(event: string, value: unknown): StudyEvent | null {
  if (event !== "changed" && event !== "presence") return null;
  const parsed = StudyEventSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** The server refused the stream for good: no access, logged out (not a failure or a busy server). */
const refused = (err: unknown) => err instanceof ResearcherApiError && err.status < 500 && err.status !== 429;

/**
 * Follows the study's events until `signal` aborts, connecting again when
 * the stream ends or fails. `onReconnect`: connected again, events may have
 * been missed meanwhile. Stops for good when the server refuses.
 */
export function followStudyEvents(
  client: Pick<ResearcherApi, "openStudyEvents">,
  options: { onEvent: (event: StudyEvent) => void; onReconnect: () => void; signal: AbortSignal },
): Promise<void> {
  return followEvents((signal) => client.openStudyEvents(signal), { ...options, parse: studyEvent, refused });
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
