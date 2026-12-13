import type { Present } from "@annotinder/contracts";
import { pageLabel } from "./tabs";
import type { NewerSave } from "../design/draft";

// How presence and live updates are said (PresenceIndicator, LiveUpdateBanner).

/** A name in little space: the first name, or what comes before an email's @. */
export const shortName = (name: string): string => name.split(/[\s@]/)[0] || name;

/** A time of day, e.g. "10:42". */
const clockTime = (date: Date): string => date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** "Anna", "Anna and Ben", "Anna, Ben and Cas". */
export function listNames(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/** "Anna Smith is active · Questions, since 10:42". */
export const describePresent = (p: Present): string =>
  `${p.name} is active · ${pageLabel(p.page)}, since ${clockTime(p.since)}`;

/** What the design editor says about a newer saved version (draft.ts `withNewer`). */
export function newerMessage({ by, at, kept }: NewerSave): string {
  if (kept)
    return `${by ?? "Someone"} saved a newer version at ${clockTime(at)}. Your unsaved changes are kept; when you save you choose whose to keep.`;
  return `Updated with ${by ? `${by}'s` : "someone's"} changes from ${clockTime(at)}`;
}
