import type { CoderProgress } from "@annotinder/contracts";

/**
 * When the session was first completed, where that isn't how it ended: the
 * coder reopened it, and answers after that date were made then. null otherwise.
 */
export function continuedAfter(coder: Pick<CoderProgress, "ended" | "firstCompleted">): string | null {
  const first = coder.firstCompleted;
  if (!first) return null;
  const ended = coder.ended?.at;
  if (ended && new Date(ended).getTime() === new Date(first).getTime()) return null;
  return `finished on ${new Date(first).toLocaleDateString(undefined, { dateStyle: "medium" })}, continued after`;
}
