import type { SyntheticEvent } from "react";

/**
 * Whether an event on a row comes from the row itself: React passes events
 * from a portal (the row's open menu) up to the row as well, and those are
 * not about the row.
 */
export const fromRow = (e: SyntheticEvent) => e.currentTarget.contains(e.target as Node);

/** Whether an event comes from a field in the row: a right-click or long press there is the field's own (copy, paste). */
export const inField = (e: SyntheticEvent) =>
  (e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]") != null;
