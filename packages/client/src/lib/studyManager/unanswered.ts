import type { CoderUnitLoopItem, DesignItem } from "@annotinder/contracts";
import { stepLabel } from "./navigationLabels";
import type { Unanswered, UnansweredPlace } from "./types";

/** What the coder left open in a unit loop. */
export interface LoopGaps {
  /** Units the coder has and hasn't finished (null: not known, divided units). */
  open: number | null;
  /** Units of the loop's history the coder started and didn't finish. */
  started: number;
}

export interface UnansweredInput {
  topSteps: DesignItem[];
  /** The furthest top-level step the coder got to: what lies before it is behind them. */
  maxReachedTopIndex: number;
  /** Whether a coder-level question has an answer that fits the current design. */
  isAnswered: (step: DesignItem) => boolean;
  loop: (loop: CoderUnitLoopItem) => LoopGaps;
}

/**
 * What the coder left unanswered behind them (docs/client.md §2): questions
 * without an answer, and units in loops they already left (new units, units
 * a design change opened again, units they started and left). The step the
 * coder got to last is where they are: its open units are simply what comes
 * next.
 */
export function findUnanswered({ topSteps, maxReachedTopIndex, isAnswered, loop }: UnansweredInput): Unanswered {
  const places: UnansweredPlace[] = [];
  const behind = Math.min(maxReachedTopIndex, topSteps.length);
  for (let index = 0; index < behind; index++) {
    const step = topSteps[index];
    const place = gapAt(step, index, isAnswered, loop);
    if (place) places.push(place);
  }
  return { count: places.reduce((n, place) => n + place.count, 0), places };
}

function gapAt(
  step: DesignItem,
  index: number,
  isAnswered: UnansweredInput["isAnswered"],
  loop: UnansweredInput["loop"],
): UnansweredPlace | null {
  const label = stepLabel(step);
  if (step.type === "question")
    return isAnswered(step) ? null : { phaseIndex: index, label, kind: "question", count: 1 };
  if (step.type !== "unit_loop") return null;
  const { open, started } = loop(step as CoderUnitLoopItem);
  // Divided units: only those the coder started are known to be theirs
  if (open === null) return started > 0 ? { phaseIndex: index, label, kind: "started_units", count: started } : null;
  return open > 0 ? { phaseIndex: index, label, kind: "units", count: open } : null;
}
