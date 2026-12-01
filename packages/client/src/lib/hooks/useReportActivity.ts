import { useCallback, useEffect } from "react";

/** What counts as the user at work: typing, clicking, scrolling, touching. Not the pointer just moving. */
const ACTIVITY_EVENTS = ["keydown", "pointerdown", "wheel", "touchstart"] as const;

/** At most this often (the server's idle time is at least 10 minutes, config.ts). */
export const REPORT_EVERY_MS = 5 * 60_000;

/**
 * While `enabled`, calls `onActivity` when it starts (or `onActivity`
 * changes), and on the user's input at most every `everyMs`.
 */
export function useOnActivity(onActivity: () => void, everyMs: number, enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    let last = -Infinity;
    const onInput = () => {
      if (Date.now() - last < everyMs) return;
      last = Date.now();
      onActivity();
    };
    onInput();
    const options = { capture: true, passive: true };
    for (const event of ACTIVITY_EVENTS) window.addEventListener(event, onInput, options);
    return () => {
      for (const event of ACTIVITY_EVENTS) window.removeEventListener(event, onInput, options);
    };
  }, [onActivity, everyMs, enabled]);
}

/**
 * While `enabled`, tells the server the user is at work (`report`): when
 * the page opens, and on their input at most every 5 minutes. A login
 * session ends after a while without activity (docs/security.md "The
 * session"), and someone writing in the editor makes no requests.
 */
export function useReportActivity(report: () => Promise<unknown>, enabled: boolean): void {
  // A failed report changes nothing here (an ended session is the API client's to report)
  const onActivity = useCallback(() => void report().catch(() => {}), [report]);
  useOnActivity(onActivity, REPORT_EVERY_MS, enabled);
}
