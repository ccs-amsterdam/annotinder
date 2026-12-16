import { useState, type ReactNode } from "react";
import {
  TEST_SET,
  type CheckAnswers,
  type CheckQuestion,
  type DesignIssue,
  type PracticeAnswers,
  type PracticeQuestion,
} from "@annotinder/contracts";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { selectClass } from "@/components/ui/select-class";
import { AnswerKeyDialog, type AnswerKeyQuestion, type CheckedQuestion } from "../units/AnswerKeyDialog";
import { EndTextFields } from "../itemForm/EndItemFields";
import { labelClass, type AnswerKeyContext } from "./helpers";

// The right answers of a unit block's practice and check units, under their
// kind in the units section (UnitKinds.tsx): per checked question the
// column with its right answers, and on practice units a message when wrong.

/** The column a question's right answers are in: one of the units' fields, or a new `<question>_answer`. */
function AnswerColumnSelect({
  question,
  value,
  fields,
  onChange,
}: {
  question: string;
  value: string;
  fields: readonly string[];
  onChange: (column: string) => void;
}) {
  const fresh = `${question}_answer`;
  const choices = [...new Set([...(value ? [value] : []), ...fields, fresh])];
  return (
    <select
      aria-label={`${question}: column with the right answers`}
      className={`${selectClass} h-7 w-fit text-xs font-normal`}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Choose the column…</option>
      {choices.map((f) => (
        <option key={f} value={f}>
          {fields.includes(f) ? f : `${f} (new column)`}
        </option>
      ))}
    </select>
  );
}

/** Checkboxes for the loop's checkable questions; a checked one with the column of its right answers (and what `extra` adds). */
function CheckedQuestions<Q extends CheckQuestion>({
  checkable,
  value,
  fields,
  extra,
  onChange,
}: {
  checkable: AnswerKeyQuestion[];
  value: Q[];
  fields: readonly string[];
  extra?: (question: Q, change: (next: Q) => void) => ReactNode;
  onChange: (questions: Q[]) => void;
}) {
  if (checkable.length === 0)
    return (
      <p className="text-[11px] text-muted-foreground">
        This block has no questions that can be checked (choices or numbers).
      </p>
    );
  const toggle = (name: string, on: boolean) =>
    onChange(
      on
        ? checkable.flatMap((c) =>
            c.name === name ? [{ question: name, answer: "" } as Q] : value.filter((v) => v.question === c.name),
          )
        : value.filter((v) => v.question !== name),
    );
  const change = (next: Q) => onChange(value.map((v) => (v.question === next.question ? next : v)));
  return (
    <div className="flex flex-col gap-1.5">
      {checkable.map(({ name }) => {
        const checked = value.find((v) => v.question === name);
        return (
          <div key={name} className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={!!checked} onChange={(e) => toggle(name, e.target.checked)} />
                <span className="font-medium">{name}</span>
              </label>
              {checked && (
                <>
                  <span className="text-muted-foreground">right answers in</span>
                  <AnswerColumnSelect
                    question={name}
                    value={checked.answer}
                    fields={fields}
                    onChange={(answer) => change({ ...checked, answer })}
                  />
                </>
              )}
            </div>
            {checked && extra?.(checked, change)}
          </div>
        );
      })}
    </div>
  );
}

/** The questions with their right-answer columns, for the answer-key dialog. */
const withColumns = (checkable: AnswerKeyQuestion[], checked: CheckQuestion[]): CheckedQuestion[] =>
  checkable.flatMap((q) => {
    const column = checked.find((c) => c.question === q.name)?.answer;
    return column ? [{ ...q, column }] : [];
  });

/** What the right answers of practice and check units need from the unit block. */
interface ChecksProps {
  checkable: AnswerKeyQuestion[];
  /** The units' fields: where right answers can be. */
  fields: readonly string[];
  answerKey?: AnswerKeyContext;
}

/**
 * The right answers of practice units (contracts `PracticeAnswersSchema`):
 * for the questions checked, coders are told after answering when they were
 * wrong (docs/architecture.md §6.2).
 */
export function PracticeChecks({
  check,
  checkable,
  fields,
  answerKey,
  onChange,
}: ChecksProps & {
  check: PracticeAnswers | undefined;
  onChange: (check: PracticeAnswers | undefined) => void;
}) {
  const practice = check ?? {};
  const questions = practice.questions ?? [];
  const update = (next: PracticeAnswers) => onChange(Object.keys(next).length > 0 ? next : undefined);
  const message = (q: PracticeQuestion, change: (next: PracticeQuestion) => void) => (
    <Input
      aria-label={`${q.question}: message when wrong`}
      className="ml-6 h-7 w-auto text-xs font-normal"
      placeholder="Message when wrong (optional), e.g. $unit.explanation"
      value={q.message ?? ""}
      onChange={(e) => {
        const { question, answer } = q;
        change({ question, answer, ...(e.target.value ? { message: e.target.value } : {}) });
      }}
    />
  );
  return (
    <div className="flex flex-col gap-2 border-l-2 border-border pl-3">
      <span className="text-xs font-semibold">Practice units: questions with feedback when a coder answers wrong</span>
      <CheckedQuestions
        checkable={checkable}
        value={questions}
        fields={fields}
        extra={message}
        onChange={(list) => {
          const next: PracticeAnswers = { ...practice, questions: list };
          if (list.length === 0) delete next.questions;
          update(next);
        }}
      />
      {questions.length > 0 && (
        <label className={labelClass}>
          Message when wrong, where a question has none (optional)
          <Input
            className="h-8 text-xs font-normal"
            placeholder="Default: the expected answer"
            value={practice.message ?? ""}
            onChange={(e) => {
              const next: PracticeAnswers = { ...practice, message: e.target.value };
              if (!e.target.value) delete next.message;
              update(next);
            }}
          />
          <span className="text-[11px] font-normal text-muted-foreground">
            Messages may use $unit and $var, like question texts. $unit.test_set is &quot;practice&quot; on practice
            units (for a note in How the unit looks).
          </span>
        </label>
      )}
      {questions.length > 0 && (
        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={practice.retry !== false}
            onChange={(e) => {
              const next: PracticeAnswers = { ...practice, retry: false };
              if (e.target.checked) delete next.retry;
              update(next);
            }}
          />
          <span>
            Answer again until right
            <span className="block text-[11px] text-muted-foreground">
              Off: coders see the message and may go on. Either way, how many tries each question took is in the export.
            </span>
          </span>
        </label>
      )}
      {answerKey && withColumns(checkable, questions).length > 0 && (
        <RightAnswersButton context={answerKey} set="practice" questions={withColumns(checkable, questions)} />
      )}
    </div>
  );
}

/**
 * The right answers of check units (contracts `CheckAnswersSchema`),
 * checked silently; with health, too many wrong answers end the session,
 * screened out, with the check's own message and redirect
 * (docs/architecture.md §6.2).
 */
export function CheckChecks({
  check,
  checkable,
  fields,
  answerKey,
  endIssues,
  onChange,
}: ChecksProps & {
  check: CheckAnswers | undefined;
  endIssues: DesignIssue[];
  onChange: (check: CheckAnswers | undefined) => void;
}) {
  const questions = check?.questions ?? [];
  const health = check?.health;
  const setHealth = (patch: Partial<NonNullable<CheckAnswers["health"]>>) =>
    check && health && onChange({ ...check, health: { ...health, ...patch } });
  return (
    <div className="flex flex-col gap-2 border-l-2 border-border pl-3">
      <span className="text-xs font-semibold">Check units: questions checked silently</span>
      <CheckedQuestions
        checkable={checkable}
        value={questions}
        fields={fields}
        onChange={(list) => onChange(list.length > 0 ? { ...check, questions: list } : undefined)}
      />
      {check && (
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={health !== undefined}
            onChange={(e) => {
              const next = { ...check };
              if (e.target.checked) next.health = { start: 5, wrong: -1, right: 0 };
              else delete next.health;
              onChange(next);
            }}
          />
          End the session when a coder answers too many wrong
        </label>
      )}
      {health && (
        <div className="flex flex-wrap items-end gap-3">
          <label className={labelClass}>
            Health at the start
            <Input
              type="number"
              min={1}
              className="h-8 w-24 text-xs font-normal"
              value={health.start}
              onChange={(e) => setHealth({ start: Number(e.target.value) })}
            />
          </label>
          <label className={labelClass}>
            Per wrong answer
            <Input
              type="number"
              max={-0.1}
              step="any"
              className="h-8 w-24 text-xs font-normal"
              value={health.wrong}
              onChange={(e) => setHealth({ wrong: Number(e.target.value) })}
            />
          </label>
          <label className={labelClass}>
            Per right answer
            <Input
              type="number"
              min={0}
              step="any"
              className="h-8 w-24 text-xs font-normal"
              value={health.right ?? 0}
              onChange={(e) => setHealth({ right: Number(e.target.value) || undefined })}
            />
          </label>
        </div>
      )}
      {health && health.wrong < 0 && (
        <p className="text-[11px] text-muted-foreground">
          Health never goes above its start. With these numbers a coder can answer{" "}
          {Math.ceil(health.start / -health.wrong) - 1} check units wrong in a row; the next one ends their session.
        </p>
      )}
      {health && (
        <div className="flex flex-col gap-3">
          <span className="text-xs font-semibold">At 0: screened out</span>
          <EndTextFields
            end={health}
            outcome="screenout"
            issues={endIssues}
            onChange={(next) => check && onChange({ ...check, health: next })}
          />
        </div>
      )}
      {answerKey && withColumns(checkable, questions).length > 0 && (
        <RightAnswersButton context={answerKey} set="check" questions={withColumns(checkable, questions)} />
      )}
    </div>
  );
}

/** Opens the answer-key dialog: the right answers of the check or practice units. */
function RightAnswersButton({
  context,
  set,
  questions,
}: {
  context: AnswerKeyContext;
  set: "check" | "practice";
  questions: CheckedQuestion[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setOpen(true)}>
        {set === "check" ? "Write check answers…" : "Write practice answers…"}
      </Button>
      {open && (
        <AnswerKeyDialog
          client={context.client}
          layout={context.layout}
          group={TEST_SET}
          set={set}
          what={set}
          questions={questions}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
