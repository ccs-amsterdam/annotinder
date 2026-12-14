import {
  supportsAgreement,
  supportsStopValue,
  type AnyVariableType,
  type DesignIssue,
  type DesignItem,
  type StopItem,
  type StopRule,
} from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { selectClass } from "@/components/ui/select-class";
import { HelpButton } from "../../../help/HelpButton";
import { IssueList } from "../IssueList";
import { issuesAt } from "../issues";

// A "Stop this unit" item (contracts design/stop.ts): its reason, its rules
// over the questions above it, and under More its scope.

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
  const usable = questions.filter((q) => supportsStopValue(q.variable) || supportsAgreement(q.variable));
  return (
    <div className="flex flex-col gap-4 border-t border-border/60 pt-4 text-xs">
      <p className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
        When a coder gets here, the answers so far are saved and the rules are checked over every coder&apos;s answers
        to the unit. When they all hold, the coder skips the rest of the unit, and new coders don&apos;t get it.
        <HelpButton topic="stop-this-unit" label="Help: stopping a unit" />
      </p>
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
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold text-foreground">Stop when</legend>
        {item.when.map((rule, i) => (
          <RuleRow
            key={i}
            rule={rule}
            questions={usable}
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
            onClick={() => set({ when: [...item.when, newRule(usable[0]!)] })}
          >
            Add a rule
          </Button>
        )}
      </fieldset>
      <ScopeFields item={item} set={set} />
    </div>
  );
}

/** A new rule on a question: coders agree on it if they can, else one coder answered its first option. */
function newRule(question: Question): StopRule {
  if (supportsAgreement(question.variable)) return { question: question.name, agree: 2 };
  return { question: question.name, value: optionValues(question.variable)[0] ?? "", coders: 1 };
}

/** A question's option values (none for options from the unit's data). */
function optionValues(variable: AnyVariableType): (string | number)[] {
  const options = (variable as { options?: { value: string | number }[] }).options;
  return Array.isArray(options) ? options.map((o) => o.value) : [];
}

/** One rule: a question, and how many coders agree on it or gave an answer. */
function RuleRow({
  rule,
  questions,
  issues,
  onChange,
  onRemove,
}: {
  rule: StopRule;
  questions: Question[];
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
            coders give the same answer to
          </option>
          <option value="value" disabled={question !== undefined && !supportsStopValue(question.variable)}>
            {count === 1 ? "coder answered" : "coders answered"}
          </option>
        </select>
        <select
          className={selectClass}
          aria-label="Question"
          value={rule.question}
          onChange={(e) => {
            const next = questions.find((q) => q.name === e.target.value);
            if (next) onChange(newRule(next));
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

/** Where the stop counts: this unit block or all, every coder or per group. */
function ScopeFields({ item, set }: { item: StopItem; set: (next: Partial<StopItem>) => void }) {
  const setScope = (next: NonNullable<StopItem["scope"]>) => {
    const scope = { ...item.scope, ...next };
    if (scope.blocks === "this") delete scope.blocks;
    if (scope.groups === "all") delete scope.groups;
    set({ scope: Object.keys(scope).length > 0 ? scope : undefined });
  };
  return (
    <details className="flex flex-col gap-2" open={item.scope !== undefined}>
      <summary className="cursor-pointer font-semibold text-foreground">More</summary>
      <label className="mt-2 flex flex-col gap-1">
        <span className="font-semibold">Stops the unit in</span>
        <select
          className={selectClass}
          value={item.scope?.blocks ?? "this"}
          onChange={(e) => setScope({ blocks: e.target.value as "this" | "all" })}
        >
          <option value="this">This unit block</option>
          <option value="all">Every unit block</option>
        </select>
      </label>
      <label className="mt-2 flex flex-col gap-1">
        <span className="font-semibold">Counts the answers of</span>
        <select
          className={selectClass}
          value={item.scope?.groups ?? "all"}
          onChange={(e) => setScope({ groups: e.target.value as "all" | "own" })}
        >
          <option value="all">Every coder</option>
          <option value="own">The coder&apos;s own group (Random groups that give units)</option>
        </select>
        <span className="text-[11px] text-muted-foreground">
          With the coder&apos;s own group, a unit stops for each group by itself.
        </span>
      </label>
    </details>
  );
}
