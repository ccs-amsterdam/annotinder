import {
  optionLabel,
  specialLabel,
  type AnyVariableType,
  type ValueAnswer,
  type VariableValue,
} from "@annotinder/contracts";
import { recentKeyChoice, showKeyChoice } from "../keyboard/keyChoice";

// Every answer shows what was chosen (docs/client.md §4 "Answer feedback"):
// the badge at the bottom of the screen (KeyChoiceFlash), with the key when
// a key chose it, and a short vibration on phones. The question moves on
// after `FEEDBACK_MS`, so the coder sees it. Coders who asked for less
// motion get neither the animation nor the wait.

/** How long an answer shows before the question moves on (ms). */
export const FEEDBACK_MS = 250;

/** Whether the coder asked for less motion (their system setting). */
export const reducedMotion = (): boolean =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

/** One answer's words: its option's label, its special answer's label, or the number. */
function valueLabel(variable: AnyVariableType, answer: ValueAnswer): string {
  if (answer.special) {
    const special = "specials" in variable ? variable.specials?.find((s) => s.kind === answer.special) : undefined;
    return special ? specialLabel(special) : answer.special;
  }
  const options = "options" in variable && Array.isArray(variable.options) ? variable.options : [];
  const option = options.find((o) => o.value === answer.value);
  return option ? optionLabel(option) : String(answer.value);
}

/** What an answer shows: the chosen values (a scale or many: how many); null for text, spans and relations. */
export function answerLabel(variable: AnyVariableType, value: VariableValue): string | null {
  if (variable.type === "text" || variable.type === "span" || variable.type === "relation") return null;
  const values = value.values ?? [];
  if (values.length === 0) return null;
  if (variable.type === "scale" || values.length > 3) return `${values.length} answers`;
  return values.map((v) => valueLabel(variable, v)).join(", ");
}

/**
 * Shows a given answer (unless a key just showed it) and vibrates briefly
 * where the device can. Returns how long to wait before moving on: 0 for
 * answers with nothing to show, and for swipes (the card flying off is
 * their feedback).
 */
export function showAnswer(variable: AnyVariableType, value: VariableValue): number {
  const label = value.done ? answerLabel(variable, value) : null;
  if (label === null || reducedMotion()) return 0;
  navigator.vibrate?.(10);
  if (!recentKeyChoice()) showKeyChoice(null, label);
  return variable.type === "swipe" ? 0 : FEEDBACK_MS;
}
