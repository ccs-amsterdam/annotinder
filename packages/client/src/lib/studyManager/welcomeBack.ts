import type { SessionResponse } from "@annotinder/contracts";
import type { StudyManagerSnapshot, WelcomeBack } from "./types";

/**
 * Where a coder coming back left off, from the session as loaded: the units
 * they finished in all loops, of how many (null when a loop's number isn't
 * known: units that still need coders without a most per coder, or a loop not reached).
 * Null for a session without finished units: nothing to come back to.
 */
export function welcomeBack(progress: SessionResponse["progress"]): WelcomeBack | null {
  const done = progress.reduce((n, loop) => n + loop.doneUnitIds.length, 0);
  if (done === 0) return null;
  const totals = progress.map((loop) => loop.totalUnits);
  const known = totals.every((total) => typeof total === "number");
  return { done, total: known ? totals.reduce<number>((n, total) => n + (total ?? 0), 0) : null };
}

/** Where a coder who joined by a link left off, if shown: not to coders who sign in (they see who they code as), nor in previews. */
export function welcomeBackShown(snapshot: StudyManagerSnapshot, preview = false): WelcomeBack | null {
  return snapshot.signIn === "required" || preview ? null : snapshot.welcomeBack;
}
