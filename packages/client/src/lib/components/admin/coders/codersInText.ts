import type { CoderResponse } from "@annotinder/contracts";

/**
 * Once coders are in: how many, and how many can still continue (their
 * access is open), e.g. "8 coders are in; 5 can still continue." Null
 * while no coder is in.
 */
export function codersInText(coders: readonly CoderResponse[]): string | null {
  if (coders.length === 0) return null;
  const open = coders.filter((c) => c.access === "open").length;
  const are = coders.length === 1 ? "1 coder is" : `${coders.length} coders are`;
  return `${are} in; ${open} can still continue.`;
}
