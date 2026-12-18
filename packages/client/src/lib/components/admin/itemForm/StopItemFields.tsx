import {
  stopScope,
  supportsAgreement,
  supportsStopValue,
  type AnyVariableType,
  type DesignIssue,
  type DesignItem,
  type StopFor,
  type StopItem,
  type StopRule,
} from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectClass } from "@/components/ui/select-class";
import { HelpButton } from "../../../help/HelpButton";
import { IssueList } from "../IssueList";
import { issuesAt } from "../issues";

// A "Stop unit if" item (contracts design/stop.ts): first for whom it stops
// the unit and in which unit blocks (that decides what a rule can say),
// then its rules over the questions above it, then its reason. For the
// coder only (`for: "me"`), a rule is on the coder's own answer.

type Question = { name: string; variable: AnyVariableType };

/**
 * The stop item's form. `questions`: the unit block's questions above it
 * (a rule can use only those).
 */
export function StopItemFields({
  item,
  questions,
  issues,
  onChange,
}: {
  item: StopItem;
  questions: Question[];
  issues: DesignIssue[];
  onChange: (updated: DesignItem) => void;
}) {
  const set = (next: Partial<StopItem>) => onChange({ ...item, ...next } as DesignItem);
  const setRule = (index: number, rule: StopRule) => set({ when: item.when.map((r, i) => (i === index ? rule : r)) });
  const me = stopScope(item).for === "me";
  const usable = questions.filter((q) => supportsStopValue(q.variable) || (!me && supportsAgreement(q.variable)));
  return (
    <div className="flex flex-col gap-4 border-t border-border/60 pt-4 text-xs">
      <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
        When a coder gets here, their answers so far are saved and the rules are checked. When they all hold, the coder
        skips the rest of the unit, and the unit stops for the coders below.
        <HelpButton topic="stop-this-unit" label="Help: stopping a unit" />
      </p>
      <ScopeFields item={item} questions={usable} set={set} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold text-foreground">Stop the unit if</legend>
        {item.when.map((rule, i) => (
          <RuleRow
            key={i}
            rule={rule}
            questions={usable}
            me={me}
            issues={issuesAt(issues, "when", i)}
            onChange={(next) => setRule(i, next)}
            onRemove={() => set({ when: item.when.filter((_, j) => j !== i) })}
          />
        ))}
        {item.when.length > 1 && <p className="text-[11px] text-muted-foreground">All rules must hold.</p>}
        <IssueList issues={issues.filter((issue) => issue.path.at(-1) === "when")} />
        {usable.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">
            Add a question above this item first: one with options to choose from.
          </p>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className="self-start"
            disabled={item.when.length >= 10}
            onClick={() => set({ when: [...item.when, newRule(usable[0]!, me)] })}
          >
            Add a rule
          </Button>
        )}
      </fieldset>
      <label className="flex flex-col gap-1.5">
        <span className="font-semibold text-foreground">Reason</span>
        <Input
          className="h-8 text-xs"
          maxLength={60}
          placeholder="done, irrelevant"
          value={item.reason}
          onChange={(e) => set({ reason: e.target.value })}
        />
        <span className="text-[11px] text-muted-foreground">Kept with the unit in the results.</span>
        <IssueList issues={issuesAt(issues, "reason")} />
      </label>
    </div>
  );
}

/**
 * A new rule on a question: coders agree on it if they can (not for the
 * coder only, `me`), else one coder answered its first option.
 */
function newRule(question: Question, me: boolean): StopRule {
  if (!me && supportsAgreement(question.variable)) return { question: question.name, agree: 2 };
  return { question: question.name, value: optionValues(question.variable)[0] ?? "", coders: 1 };
}

/** A rule for the coder only: on their own answer (an answered value, by 1 coder). */
function ownRule(rule: StopRule, questions: Question[]): StopRule {
  if ("value" in rule) return { ...rule, coders: 1 };
  const question = questions.find((q) => q.name === rule.question);
  return question ? newRule(question, true) : { question: rule.question, value: "", coders: 1 };
}

/** A question's option values (none for options from the unit's data). */
function optionValues(variable: AnyVariableType): (string | number)[] {
  const options = (variable as { options?: { value: string | number }[] }).options;
  return Array.isArray(options) ? options.map((o) => o.value) : [];
}

/** One rule: a question, and how many coders agree on it or gave an answer (for the coder only, `me`: the coder's answer). */
function RuleRow({
  rule,
  questions,
  me,
  issues,
  onChange,
  onRemove,
}: {
  rule: StopRule;
  questions: Question[];
  me: boolean;
  issues: DesignIssue[];
  onChange: (rule: StopRule) => void;
  onRemove: () => void;
}) {
  const question = questions.find((q) => q.name === rule.question);
  const values = question ? optionValues(question.variable) : [];
  const count = "value" in rule ? rule.coders : rule.agree;
  const kind = "value" in rule ? "value" : "agree";
  const setKind = (next: string) =>
    onChange(
      next === "agree"
        ? { question: rule.question, agree: Math.max(2, count) }
        : { question: rule.question, value: values[0] ?? "", coders: count },
    );
  const setCount = (n: number) => onChange("value" in rule ? { ...rule, coders: n } : { ...rule, agree: n });
  return (
    <div className="flex flex-col gap-1 rounded-md border border-border/60 p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {me ? (
          <span>The coder answered</span>
        ) : (
          <>
            <Input
              type="number"
              min={kind === "agree" ? 2 : 1}
              className="h-8 w-16 text-xs"
              aria-label="Coders"
              value={count}
              onChange={(e) => setCount(Number(e.target.value) || 1)}
            />
            <select className={selectClass} aria-label="Rule" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="agree" disabled={question !== undefined && !supportsAgreement(question.variable)}>
                coders agree on
              </option>
              <option value="value" disabled={question !== undefined && !supportsStopValue(question.variable)}>
                {count === 1 ? "coder answered" : "coders answered"}
              </option>
            </select>
          </>
        )}
        <select
          className={selectClass}
          aria-label="Question"
          value={rule.question}
          onChange={(e) => {
            const next = questions.find((q) => q.name === e.target.value);
            if (next) onChange(newRule(next, me));
          }}
        >
          {!question && <option value={rule.question}>{rule.question || "(choose)"}</option>}
          {questions.map((q) => (
            <option key={q.name} value={q.name}>
              {q.name}
            </option>
          ))}
        </select>
        {"value" in rule && (
          <select
            className={selectClass}
            aria-label="Answer"
            value={String(rule.value)}
            onChange={(e) =>
              onChange({ ...rule, value: values.find((v) => String(v) === e.target.value) ?? e.target.value })
            }
          >
            {!values.some((v) => String(v) === String(rule.value)) && (
              <option value={String(rule.value)}>{String(rule.value)}</option>
            )}
            {values.map((v) => (
              <option key={String(v)} value={String(v)}>
                {String(v)}
              </option>
            ))}
          </select>
        )}
        <Button size="sm" variant="ghost" className="ml-auto h-7 px-2" aria-label="Remove rule" onClick={onRemove}>
          Remove
        </Button>
      </div>
      <IssueList issues={issues} />
    </div>
  );
}

/**
 * For whom the unit stops (the coder's group, the default; everyone; the
 * coder only), and in which unit blocks (every one, the default, or this
 * one; not for the coder only: their later blocks). Switching to the coder
 * only makes the rules about the coder's own answer.
 */
function ScopeFields({
  item,
  questions,
  set,
}: {
  item: StopItem;
  questions: Question[];
  set: (next: Partial<StopItem>) => void;
}) {
  const scope = stopScope(item);
  const setScope = (next: NonNullable<StopItem["scope"]>) => {
    const changed = { ...item.scope, ...next };
    if (changed.blocks === "all" || changed.for === "me") delete changed.blocks;
    if (changed.for === "group") delete changed.for;
    const when = changed.for === "me" ? item.when.map((rule) => ownRule(rule, questions)) : item.when;
    set({ when, scope: Object.keys(changed).length > 0 ? changed : undefined });
  };
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1">
        <span className="font-semibold text-foreground">For whom</span>
        <select
          className={selectClass}
          value={scope.for}
          onChange={(e) => setScope({ for: e.target.value as StopFor })}
        >
          <option value="group">The coder&apos;s group</option>
          <option value="everyone">Everyone</option>
          <option value="me">Only this coder</option>
        </select>
        <span className="text-[11px] text-muted-foreground">{FOR_WHOM_HINT[scope.for]}</span>
      </label>
      {scope.for !== "me" && (
        <label className="flex flex-col gap-1">
          <span className="font-semibold text-foreground">Stops the unit in</span>
          <select
            className={selectClass}
            value={scope.blocks}
            onChange={(e) => setScope({ blocks: e.target.value as "this" | "all" })}
          >
            <option value="all">Every unit block</option>
            <option value="this">This unit block</option>
          </select>
        </label>
      )}
    </div>
  );
}

/** What each choice of for whom means. */
const FOR_WHOM_HINT: Record<StopFor, string> = {
  group:
    "Only the answers of the coders in the coder's group count, and the unit stops for that group. Without group sets, that is every coder.",
  everyone: "Every coder's answers count; new coders don't get the unit.",
  me: "Only the coder's own answer counts: they skip the rest of the unit, and the unit in their later unit blocks. Other coders still get it.",
};
