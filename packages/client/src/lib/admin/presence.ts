import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { Present, StudyPage } from "@annotinder/contracts";
import type { ResearcherApi } from "../api/httpResearcherApi";
import { useOnActivity } from "../hooks/useReportActivity";

// Presence (docs/client.md §7): who else is at work in the study, and on
// which page. The study's event stream tells (`presence` events, kept here
// per study by useStudyEvents); this researcher's own heartbeat goes on their
// input, like the activity report, and ends when they leave. Per browser tab:
// closing one tab leaves the user present in another.

/** A heartbeat at most this often while the user is at work (the server forgets them 90 s after the last). */
export const PRESENCE_EVERY_MS = 45_000;

/** This browser tab (this page load), as the server tells tabs apart. */
const TAB = Math.random().toString(36).slice(2, 12);

const NOBODY: Present[] = [];
const present = new Map<number, Present[]>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** Who else is present in the study, as its event stream said last. */
export function setPresence(studyId: number, who: Present[]): void {
  if (who.length > 0) present.set(studyId, who);
  else present.delete(studyId);
  listeners.forEach((listener) => listener());
}

/** Who else is present in the study (never yourself: the server leaves you out). */
export function useStudyPresence(studyId: number | undefined): Present[] {
  return useSyncExternalStore(
    subscribe,
    () => (studyId === undefined ? NOBODY : (present.get(studyId) ?? NOBODY)),
    () => NOBODY,
  );
}

/**
 * Tells the server this researcher is at work on `page` of the study: now,
 * and on their input at most every 45 s. Leaving the study's pages, or
 * closing the browser's page, ends it.
 */
export function usePresenceHeartbeat(client: ResearcherApi, page: StudyPage): void {
  // Failures change nothing here (an ended session is the API client's to report)
  const report = useCallback(() => void client.reportPresence(TAB, page).catch(() => {}), [client, page]);
  useOnActivity(report, PRESENCE_EVERY_MS, true);
  useEffect(() => {
    const leave = () => void client.leavePresence(TAB).catch(() => {});
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [client]);
}
