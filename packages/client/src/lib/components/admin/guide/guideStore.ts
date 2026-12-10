import { useSyncExternalStore } from "react";
import type { TabId } from "../../../admin/tabs";
import { GUIDE_FLOW, firstStepOn } from "./guideSteps";
import { studyPageOf } from "./parseGuide";

// The guide's state: one guide for the researcher UI (`GuideDialog`, mounted
// with a study's pages), opened from anywhere with `openGuide`: at a step,
// else where it was last in this session (kept in memory only) if that is
// about the same page, else at the first step about the page.

interface GuidePosition {
  /** The section (`GUIDE_SECTIONS` index) and its step. */
  section: number;
  step: number;
}

let open: GuidePosition | null = null;
/** Where the guide was last (this session). */
let last: GuidePosition | null = null;
/** The researcher made their first study: asked whether to take the guide (`GuidePrompt`). */
let prompt = false;

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/**
 * Opens the guide at a step (by id); else at the step last open, when it is
 * about this page; else at the first step about the page.
 */
export function openGuide(page: TabId, stepId?: string): void {
  const named = stepId ? GUIDE_FLOW.find((f) => f.step.id === stepId) : undefined;
  if (named) return goTo({ section: named.s, step: named.i });
  goTo(last && pageAt(last) === page ? last : firstStepOn(page));
}

/** The study page a step shows (null: none, or the coding screen). */
function pageAt({ section, step }: GuidePosition): TabId | null {
  const sample = GUIDE_FLOW.find((f) => f.s === section && f.i === step)?.step.sample;
  return sample ? studyPageOf(sample.page) : null;
}

/** Shows a step. */
export function goTo(position: GuidePosition): void {
  open = last = position;
  emit();
}

export function closeGuide(): void {
  open = null;
  emit();
}

/** Asks, once the study opens, whether to take the guide (after a researcher's first study). */
export function requestGuidePrompt(): void {
  prompt = true;
  emit();
}

/** The answer to the prompt: yes opens the guide at its start. */
export function answerGuidePrompt(yes: boolean): void {
  prompt = false;
  if (yes) goTo({ section: 0, step: 0 });
  else emit();
}

/** The open step (null: the guide is closed). */
export const guidePosition = (): GuidePosition | null => open;

export function useGuide(): GuidePosition | null {
  return useSyncExternalStore(subscribe, guidePosition, () => null);
}

export function useGuidePrompt(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => prompt,
    () => false,
  );
}
