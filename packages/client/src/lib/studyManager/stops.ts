import { decidedByOwnAnswers, stopHolds, type StopItem, type VariableValue } from "@annotinder/contracts";
import { questionsAbove, type LoopStepStop, type Steps } from "../codebook/tree";
import type { OpenUnit } from "./Position";

// "Stop this unit" items while coding (contracts design/stop.ts). A stop
// whose rules count only the coder's own answers is checked here; one that
// counts other coders' answers is checked by the server when the coder
// passes it (a save point, `StudyManager.checkStop`). A stopped unit's steps
// end at the stop: the questions after it are saved as skipped. Test units
// ignore stops.

/** Where a unit's steps end: at the stop the server said stops it (`stopped`), or one the coder's answers stop. */
export function stopCut(steps: Steps, stopped: number | undefined, ignoresStops: boolean): number | undefined {
  if (ignoresStops) return undefined;
  const holds = (stop: LoopStepStop) =>
    stop.index === stopped || (decidedByOwnAnswers(stop.item) && stopHolds(stop.item, [steps.visible]));
  return steps.stops.find(holds)?.at;
}

/** The steps before a cut: the questions after it aren't shown, and their answers don't count. */
export function cutSteps(steps: Steps, at: number): Steps {
  const visible = { ...steps.visible };
  for (const step of steps.steps.slice(at)) if (step.type === "question") delete visible[step.name];
  return { ...steps, steps: steps.steps.slice(0, at), layouts: steps.layouts.slice(0, at), visible };
}

/**
 * The stop right before step `index` that the server checks: its rules
 * count other coders' answers, and there is something to skip after it
 * (or it stopped the unit, and is checked again).
 */
export function serverStopAt(unit: OpenUnit, index: number): LoopStepStop | undefined {
  if (unit.unit.ignoresStops) return undefined;
  return unit.stops.find(
    (stop) =>
      stop.at === index &&
      !decidedByOwnAnswers(stop.item) &&
      (stop.index === unit.stopped || stop.at < unit.steps.length),
  );
}

/** A save point's answers: every question of the loop above the stop, `skip` for those not shown. */
export function answersAbove(
  loop: Parameters<typeof questionsAbove>[0],
  stop: StopItem,
  visible: Record<string, VariableValue>,
): Record<string, VariableValue> {
  return Object.fromEntries(
    questionsAbove(loop, stop).map((name) => [
      name,
      visible[name] ? { ...visible[name], done: true } : { done: true, skip: true },
    ]),
  );
}
