import {
  CHECKABLE_TYPES,
  type AnyVariableType,
  type CheckQuestion,
  type DesignItem,
  type UnitLayout,
} from "@annotinder/contracts";
import type { AnswerKeyQuestion, CheckedQuestion } from "../units/AnswerKeyDialog";
import { branchInner } from "../../../codebook/tree";
import type { ResearcherApi } from "../../../api/httpResearcherApi";

// Shared by the unit block form's parts: classes, the block's questions, number fields.

export const labelClass = "flex flex-col gap-1 text-xs font-semibold";

/** The names of a loop's questions, in order (through branches). */
export function questionNames(items: DesignItem[]): string[] {
  return items.flatMap((i) => (branchInner(i) ? questionNames(branchInner(i)!) : "name" in i ? [i.name] : []));
}

/** A loop's questions with their answer types (through branches). */
export function questionsOf(items: DesignItem[]): { name: string; variable: AnyVariableType }[] {
  return items.flatMap((i) =>
    branchInner(i) ? questionsOf(branchInner(i)!) : "variable" in i ? [{ name: i.name, variable: i.variable }] : [],
  );
}

/** The loop's questions that check and practice units can check (compared by value). */
export function checkableQuestions(items: DesignItem[]): AnswerKeyQuestion[] {
  return items.flatMap((i): AnswerKeyQuestion[] => {
    if (branchInner(i)) return checkableQuestions(branchInner(i)!);
    return "variable" in i && (CHECKABLE_TYPES as readonly string[]).includes(i.variable.type)
      ? [{ name: i.name, variable: i.variable }]
      : [];
  });
}

/** The checked questions with the columns of their right answers (those without a column left out). */
export const withColumns = (checkable: AnswerKeyQuestion[], checked: readonly CheckQuestion[]): CheckedQuestion[] =>
  checkable.flatMap((q) => {
    const column = checked.find((c) => c.question === q.name)?.answer;
    return column ? [{ ...q, column }] : [];
  });

/** What "Right answers…" needs: the API and the loop's layout. */
export interface AnswerKeyContext {
  client: ResearcherApi;
  layout: UnitLayout;
}

export const numberOrUndefined = (v: string) => (v === "" ? undefined : Number(v));

/** A range without empty ends; undefined when both are empty. */
export function range(min: number | undefined, max: number | undefined) {
  const out = { ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) };
  return Object.keys(out).length ? out : undefined;
}
