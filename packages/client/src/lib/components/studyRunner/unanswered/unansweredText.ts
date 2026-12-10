import type { UnansweredPlace } from "../../../studyManager/types";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** How many are unanswered, in a few words: "3 unanswered". */
export const unansweredTitle = (count: number) => `${count} unanswered`;

/** One place the coder left something open, as a line: "First: 2 units to code". */
export function placeText(place: UnansweredPlace): string {
  switch (place.kind) {
    case "question":
      return `${place.label}: not answered`;
    case "units":
      return `${place.label}: ${plural(place.count, "unit")} to code`;
    case "started_units":
      return `${place.label}: ${plural(place.count, "unit")} started, not finished`;
  }
}

/** What "Show unanswered" does, in one sentence. */
export const SHOW_UNANSWERED_HELP = "Takes you to each unanswered question in turn, then back to where you were.";
