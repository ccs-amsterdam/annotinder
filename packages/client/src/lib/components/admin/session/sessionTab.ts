import { useSyncExternalStore } from "react";
import type { SessionItem } from "@annotinder/contracts";

/** The Study entry form's tabs (SessionItemForm, opened from the Start row): how the coding screen looks, a crowd's URL parameters. */
export type SessionTab = "urlParams" | "display";

// The open tab, shared by the form and its preview and JSON panes (ItemPanel).
let current: SessionTab = "display";
const listeners = new Set<() => void>();

export function setSessionTab(tab: SessionTab): void {
  current = tab;
  listeners.forEach((l) => l());
}

export function useSessionTab(): [SessionTab, (tab: SessionTab) => void] {
  const tab = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => current,
  );
  return [tab, setSessionTab];
}

/** Each tab's name. */
export const SESSION_PART_LABELS: Record<SessionTab, string> = {
  urlParams: "URL parameters",
  display: "Display",
};

/** Whether the Study entry shows URL parameters: a crowd's, or a team's design that still has some (an error: to remove them). */
export const hasUrlParams = (item: Pick<SessionItem, "urlParams">, team: boolean) =>
  !team || (item.urlParams?.length ?? 0) > 0;
