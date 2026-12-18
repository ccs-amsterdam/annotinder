import type { StudyResponse } from "@annotinder/contracts";

// The study's settings in words, for the Settings page's summary (SettingsSummary).

/** A length of time in words, in the largest unit it is a whole number of: "3 days", "90 minutes". */
export function durationText(minutes: number): string {
  const [unit, size] =
    minutes > 0 && minutes % (24 * 60) === 0
      ? ["day", 24 * 60]
      : minutes % 60 === 0 && minutes > 0
        ? ["hour", 60]
        : ["minute", 1];
  const n = minutes / size;
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

/** The time to finish in words. */
export function finishText(study: Pick<StudyResponse, "finishMinutes" | "finishBy">): string {
  const parts = [
    study.finishMinutes ? `${durationText(study.finishMinutes)} after starting` : null,
    study.finishBy
      ? `before ${new Date(study.finishBy).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`
      : null,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(", and ") : "no limit";
}

/** What happens when coders finish, in words. */
export function reopenText(reopenMinutes: number | null): string {
  if (reopenMinutes === null) return "their session stays open";
  if (reopenMinutes === 0) return "their session closes at once";
  return `their session closes after ${durationText(reopenMinutes)}`;
}

/** What the study's sensitive actions need, in words. */
export function securityText({ stepUp, secondFactor }: StudyResponse["security"]): string {
  const needs = [stepUp && "signing in again", secondFactor && "a second factor"].filter(Boolean);
  return needs.length > 0 ? `sensitive actions need ${needs.join(" and ")}` : "nothing extra for sensitive actions";
}
