import type { CoderChange, DistributionMode, ExistingCoders } from "@annotinder/contracts";

// What the Coders page says when a change of setting affects coders who are
// in (contracts join.ts `CoderChange`): the question when saving, and the
// stored answer under the setting.

/**
 * The setting a change is of: how coders join (sign-in turned on), or the
 * unit distribution, `to` the new way and `from` the way the coders who are
 * in have (null: more than one, or unknown).
 */
export type ChangedSetting =
  { setting: "join" } | { setting: "distribution"; from: DistributionMode | null; to: DistributionMode };

/** The units a way of getting units gives, as part of a sentence. */
const UNITS: Record<DistributionMode, string> = {
  all: "all units",
  own: "the units of their set",
  divided: "units that still need coders",
};

const coders = (n: number) => `${n} coder${n === 1 ? "" : "s"}`;

export function changeTitle(about: ChangedSetting): string {
  return about.setting === "join" ? "Coders who joined without signing in" : "Coders who get units another way";
}

/** The dialog's body: who can still continue with the question, then who finished for good. */
export function changeLines(change: CoderChange, about: ChangedSetting): string[] {
  const { canContinue, reopenable, finished } = change.affected;
  const reopen = reopenable > 0 ? ` (${reopenable} of them finished, but can reopen)` : "";
  const who = `${coders(canContinue)} can still continue${reopen}.`;
  const lines = [`${who} ${question(change, about)}`];
  if (finished > 0) lines.push(`${coders(finished)} finished: nothing changes for them.`);
  return lines;
}

function question(change: CoderChange, about: ChangedSetting): string {
  if (about.setting === "join") return "They joined by the link, without signing in. Can they still continue that way?";
  const now = about.from ? `They get ${UNITS[about.from]}.` : "They get units another way.";
  return `${now} ${change.choices.includes("move") ? `Move them to ${UNITS[about.to]} too?` : "What happens to them?"}`;
}

/** The choices in the order of the buttons, each with what it does. */
export const CHOICES: { choice: ExistingCoders; label: string; text: string }[] = [
  { choice: "keep", label: "Keep", text: "they continue as they were" },
  { choice: "move", label: "Move", text: "they get the new way" },
  { choice: "block", label: "Block", text: "they can't continue; their answers stay; you can undo it per coder" },
];

/** The choice the dialog starts on: Block when sign-in is turned on, Keep for the distribution. */
export function defaultChoice(change: CoderChange, about: ChangedSetting): ExistingCoders | undefined {
  const preferred = about.setting === "join" ? "block" : "keep";
  return change.choices.includes(preferred) ? preferred : change.choices[0];
}

/**
 * The stored answer under a setting: "At the next deploy: 6 coders keep the
 * units of their set." null: nothing to say (no coder can still continue),
 * or not answered yet.
 */
export function storedChoiceText(change: CoderChange, about: ChangedSetting): string | null {
  const n = change.affected.canContinue;
  if (n === 0 || change.choice === null) return null;
  return `At the next deploy: ${coders(n)} ${choiceText(change.choice, n, about)}.`;
}

function choiceText(choice: ExistingCoders, n: number, about: ChangedSetting): string {
  const s = n === 1 ? "s" : "";
  if (choice === "block") return `${n === 1 ? "is" : "are"} blocked`;
  if (about.setting === "join") return `who joined without signing in can continue`;
  if (choice === "move") return `move${s} to ${UNITS[about.to]}`;
  return `keep${s} ${about.from ? UNITS[about.from] : "the way they get units"}`;
}

/** A change nobody answered yet (e.g. coders joined after the setting was saved); null when answered or about nobody. */
export function unansweredText(change: CoderChange): string | null {
  const n = change.affected.canContinue;
  if (n === 0 || change.choice !== null) return null;
  return `This affects ${coders(n)} who can still continue: choose what happens to them at the next deploy.`;
}
