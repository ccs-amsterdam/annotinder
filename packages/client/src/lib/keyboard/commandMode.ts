import { useSyncExternalStore } from "react";
import { useLeader } from "./leader";

// Command mode (docs/client.md §4 "Keyboard"): while Ctrl (or ⌘) is held,
// or after the leader key /, the screen shows the command keys on the
// buttons themselves (←, →, ↵, the special answers' 0 and -) instead of the
// answer keys. Holding starts showing them after a moment, so a quick Ctrl
// + C doesn't flash them.

/** How long Ctrl is held before the command keys show (ms). */
export const HOLD_MS = 300;

let held = false;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(on: boolean): void {
  if (held === on) return;
  held = on;
  listeners.forEach((l) => l());
}

/** Ctrl or ⌘ went down (shown after `HOLD_MS`) or up. */
export function setCommandKeyHeld(down: boolean): void {
  clearTimeout(timer);
  if (down) timer = setTimeout(() => set(true), HOLD_MS);
  else set(false);
}

/** Whether the command keys show: Ctrl or ⌘ held, or the leader pressed. */
export function useCommandMode(): boolean {
  const leader = useLeader();
  const ctrl = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => held,
    () => false,
  );
  return leader || ctrl;
}
