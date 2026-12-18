import { z } from "zod";
import { SafeNameSchema } from "../common.js";
import type { VariableValue } from "../variableValue.js";
import { sameValue } from "./options.js";
import type { AnyVariableType } from "./variableTypes.js";

// Stopping rules (docs/architecture.md §6.3, stop items): a "Stop unit if" item in a
// unit block. When a coder reaches it, the answers above it are saved and
// its rule is checked over every coder's current answers to the unit: when
// it holds, the coder skips the rest of the unit, and the unit leaves the
// queue for new coders (in its scope). "Stopped" is never stored: it is the
// rule holding for the current answers, so a corrected answer brings the
// unit back. Test units ignore it.

/**
 * One condition of a stop item, over coders' answers to a question above it
 * in the same unit block: `agree` coders gave the same answer, or `coders`
 * coders answered `value`.
 */
export const StopRuleSchema = z.union([
  z.strictObject({
    question: SafeNameSchema,
    agree: z.number().int().min(2, "At least 2 coders agree").max(1000),
  }),
  z.strictObject({
    question: SafeNameSchema,
    value: z.union([z.string(), z.number()]).describe("An option value of the question"),
    coders: z.number().int().min(1).max(1000),
  }),
]);
export type StopRule = z.infer<typeof StopRuleSchema>;

/** For whom a stop item stops the unit: every coder, the coders of the coder's group, or only the coder. */
export const StopForSchema = z.enum(["everyone", "group", "me"]);
export type StopFor = z.infer<typeof StopForSchema>;

/**
 * Stops the unit when all of `when` hold. `reason` (e.g. done, irrelevant)
 * is kept with the unit in the results. For whom (`scope.for`): the coder's
 * group (default; only the answers of the coders in it count, and the unit
 * stops for that group; without group sets, every coder is one group),
 * everyone (every coder's answers count), or me (the coder's own answers:
 * the unit is skipped in the coder's later unit blocks, so no `blocks`).
 * Blocks: every unit block (default) or this one.
 */
export const StopItemSchema = z.strictObject({
  type: z.literal("stop"),
  // Empty while the editor's form is new: a design issue (semanticIssues.ts)
  reason: z.string().trim().max(60).describe("Why the unit stops, shown in the results: e.g. done, irrelevant"),
  when: z
    .array(StopRuleSchema)
    .max(10)
    .describe("All must hold: { question, agree: n } or { question, value, coders: n }"),
  scope: z
    .strictObject({
      blocks: z
        .enum(["this", "all"])
        .optional()
        .describe("Default all: the unit stops in every unit block with it; this: in this unit block only"),
      for: StopForSchema.optional().describe(
        "Default group: the answers of the coder's group count, for that group (without group sets: every coder's); everyone: every coder's answers count; me: the coder's own answers, for that coder in their later unit blocks",
      ),
    })
    .optional(),
});
export type StopItem = z.infer<typeof StopItemSchema>;

/** A stop item's scope with its defaults. */
export function stopScope(stop: Pick<StopItem, "scope">): { blocks: "this" | "all"; for: StopFor } {
  return { blocks: stop.scope?.blocks ?? "all", for: stop.scope?.for ?? "group" };
}

/** Whether coders' answers to a question can agree: one categorical answer (nominal without `multiple`, ordinal, swipe). */
export function supportsAgreement(variable: AnyVariableType): boolean {
  return (
    (variable.type === "nominal" && !variable.multiple) || variable.type === "ordinal" || variable.type === "swipe"
  );
}

/** Whether a rule can ask for a value of a question: one that picks options (nominal, also several, ordinal, swipe). */
export function supportsStopValue(variable: AnyVariableType): boolean {
  return variable.type === "nominal" || variable.type === "ordinal" || variable.type === "swipe";
}

/** A canonical text of an answer's values (null: no answer), to compare coders' answers. */
function answerKey(answer: VariableValue | undefined): string | null {
  if (!answer || answer.skip || !answer.values?.length) return null;
  return answer.values
    .map((v) => `${v.item ?? ""}:${JSON.stringify(v.value ?? v.special)}`)
    .sort()
    .join("|");
}

/** Whether an answer has this value. */
function hasValue(answer: VariableValue | undefined, value: string | number): boolean {
  return (
    !!answer && !answer.skip && (answer.values ?? []).some((v) => v.value !== undefined && sameValue(v.value, value))
  );
}

/** Whether a rule holds over coders' answers to the unit (one record per coder). */
function ruleHolds(rule: StopRule, coders: readonly Record<string, VariableValue>[]): boolean {
  if ("value" in rule) return coders.filter((c) => hasValue(c[rule.question], rule.value)).length >= rule.coders;
  const counts = new Map<string, number>();
  for (const coder of coders) {
    const key = answerKey(coder[rule.question]);
    if (key !== null) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Math.max(0, ...counts.values()) >= rule.agree;
}

/** Whether a stop item holds over coders' answers to the unit: all of its rules (and it has one). */
export function stopHolds(stop: Pick<StopItem, "when">, coders: readonly Record<string, VariableValue>[]): boolean {
  return stop.when.length > 0 && stop.when.every((rule) => ruleHolds(rule, coders));
}

/**
 * Whether one coder's own answers decide a stop item (every rule is "1
 * coder answered ...", as with for me): checked in the browser.
 */
export function decidedByOwnAnswers(stop: Pick<StopItem, "when">): boolean {
  return stop.when.length > 0 && stop.when.every((rule) => "coders" in rule && rule.coders === 1);
}

/** The questions a stop item's rules ask about. */
export function stopQuestions(stop: Pick<StopItem, "when">): string[] {
  return [...new Set(stop.when.map((rule) => rule.question))];
}

/** The stop items of a unit block (directly in it), in order: their number is their place in this list. */
export function loopStops(children: readonly unknown[]): StopItem[] {
  return children.filter((item): item is StopItem => (item as { type?: unknown } | null)?.type === "stop");
}

/**
 * A stop item's rules in words, as the editor shows them: "1 coder
 * answered relevant = no and 2 coders gave the same answer to tone"; for
 * me "the coder answered relevant = no".
 */
export function stopSummary(stop: Pick<StopItem, "when" | "scope">): string {
  const me = stopScope(stop).for === "me";
  return stop.when
    .map((rule) => {
      if (!("value" in rule)) return `${rule.agree} coders gave the same answer to ${rule.question}`;
      const who = me ? "the coder" : `${rule.coders} ${rule.coders === 1 ? "coder" : "coders"}`;
      return `${who} answered ${rule.question} = ${rule.value}`;
    })
    .join(" and ");
}
