import { useSyncExternalStore } from "react";
import type { SessionItem } from "@annotinder/contracts";

/** The Study entry form's parts (SessionItemForm): the URL parameters, how the coding screen looks. */
export type SessionTab = "urlParams" | "display";

// The open part, shared by the form and the buttons above the tree (SessionHeader), which open it on a part.
let current: SessionTab = "urlParams";
const listeners = new Set<() => void>();

function setSessionTab(tab: SessionTab): void {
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

/** Each part's name, as the buttons above the tree and the panel's header call it. */
export const SESSION_PART_LABELS: Record<SessionTab, string> = {
  urlParams: "URL parameters",
  display: "Display",
};

/** Whether the Study entry shows URL parameters: a crowd's, or a team's design that still has some (an error: to remove them). */
export const hasUrlParams = (item: Pick<SessionItem, "urlParams">, team: boolean) =>
  !team || (item.urlParams?.length ?? 0) > 0;
