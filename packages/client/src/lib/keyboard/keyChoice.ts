import { useSyncExternalStore } from "react";

// The answer last chosen, by a key (`useKeyTargets`) or otherwise
// (`showAnswer`): shown for a moment (`KeyChoiceFlash`), so a coder who
// chose the wrong one sees it.

export interface KeyChoice {
  /** The key pressed (or typed letters; null: not a key), and the answer chosen. */
  key: string | null;
  label: string;
  /** Counts up, so the same answer twice shows twice. */
  n: number;
  /** When it was shown (ms). */
  at: number;
}

let current: KeyChoice | null = null;
let count = 0;
const listeners = new Set<() => void>();

export function showKeyChoice(key: string | null, label: string): void {
  current = { key, label, n: ++count, at: Date.now() };
  listeners.forEach((l) => l());
}

/** Whether a key chose an answer a moment ago (the answer it gives is already shown). */
export const recentKeyChoice = (): boolean => current !== null && current.key !== null && Date.now() - current.at < 100;

export function useKeyChoice(): KeyChoice | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
}
