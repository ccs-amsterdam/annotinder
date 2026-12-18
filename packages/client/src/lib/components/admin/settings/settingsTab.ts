import { useSyncExternalStore } from "react";

/** The Settings page's tabs (docs/client.md §7). */
export const SETTINGS_TABS = ["Study", "Access", "Coder sessions", "API and MCP keys"] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

// The open tab, shared so other pages (the Coders page's contact person link) can open Settings on a tab.
let current: SettingsTab = "Study";
const listeners = new Set<() => void>();

/** Opens Settings on this tab, the next time it shows (or now, if it shows). */
export function setSettingsTab(tab: SettingsTab): void {
  current = tab;
  listeners.forEach((l) => l());
}

export function useSettingsTab(): [SettingsTab, (tab: SettingsTab) => void] {
  const tab = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => current,
  );
  return [tab, setSettingsTab];
}
