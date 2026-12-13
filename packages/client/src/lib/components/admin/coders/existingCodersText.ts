import type { CoderChange, ExistingCoders } from "@annotinder/contracts";

// What Settings says when turning sign-in on affects coders who joined by
// the link (contracts join.ts `CoderChange`): the question when saving, and
// the stored answer under the setting.

const coders = (n: number) => `${n} coder${n === 1 ? "" : "s"}`;

export const CHANGE_TITLE = "Coders who joined without signing in";

/** The dialog's body: who can still continue with the question, then who finished for good. */
export function changeLines(change: CoderChange): string[] {
  const { canContinue, reopenable, finished } = change.affected;
  const reopen = reopenable > 0 ? ` (${reopenable} of them finished, but can reopen)` : "";
  const who = `${coders(canContinue)} can still continue${reopen}.`;
  const lines = [`${who} They joined by the link, without signing in. Can they still continue that way?`];
  if (finished > 0) lines.push(`${coders(finished)} finished: nothing changes for them.`);
  return lines;
}

/** The choices in the order of the buttons, each with what it does. */
export const CHOICES: { choice: ExistingCoders; label: string; text: string }[] = [
  { choice: "keep", label: "Keep", text: "they continue as they were" },
  { choice: "block", label: "Block", text: "they can't continue; their answers stay; you can undo it per coder" },
];

/** The choice the dialog starts on: Block. */
export function defaultChoice(change: CoderChange): ExistingCoders | undefined {
  return change.choices.includes("block") ? "block" : change.choices[0];
}

/**
 * The stored answer under the setting: "At the next deploy: 6 coders who
 * joined without signing in can continue." null: nothing to say (no coder
 * can still continue), or not answered yet.
 */
export function storedChoiceText(change: CoderChange): string | null {
  const n = change.affected.canContinue;
  if (n === 0 || change.choice === null) return null;
  const does =
    change.choice === "block" ? `${n === 1 ? "is" : "are"} blocked` : "who joined without signing in can continue";
  return `At the next deploy: ${coders(n)} ${does}.`;
}

/** A change nobody answered yet (e.g. coders joined after the setting was saved); null when answered or about nobody. */
export function unansweredText(change: CoderChange): string | null {
  const n = change.affected.canContinue;
  if (n === 0 || change.choice !== null) return null;
  return `This affects ${coders(n)} who can still continue: choose what happens to them at the next deploy.`;
}
