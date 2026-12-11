import { DEFAULT_BATCH_SIZE, type AgreementCandidate, type Divide } from "@annotinder/contracts";
import { Input } from "@/components/ui/input";
import { numberOrUndefined, range } from "../unitLoop/helpers";
import { selectClass } from "@/components/ui/select-class";

// The numbers of divided units (contracts `DivideSchema`): coders per unit
// (or until coders agree), units per coder, and the priority.

/** Divided units' numbers as a small grid, then the agreement questions and the priority. */
export function DivideEditor({
  divide,
  candidates,
  onChange,
}: {
  divide: Divide;
  /** The questions an agreement could be on (contracts `agreementCandidates`). */
  candidates: AgreementCandidate[];
  onChange: (divide: Divide) => void;
}) {
  const set = (next: Partial<Divide>) => {
    const merged: Divide = { ...divide, ...next };
    for (const key of Object.keys(merged) as (keyof Divide)[]) if (merged[key] === undefined) delete merged[key];
    onChange(merged);
  };
  return (
    <div className="flex flex-col gap-3 text-xs">
      <div className="grid grid-cols-[auto_5.5rem_5.5rem] items-center gap-x-2 gap-y-1.5">
        <span />
        <span className="font-semibold text-muted-foreground">at least</span>
        <span className="font-semibold text-muted-foreground">at most</span>
        <UnitsPerCoder divide={divide} set={set} />
        <CodersPerUnit divide={divide} candidates={candidates} set={set} />
      </div>
      <p className="text-[11px] text-muted-foreground">
        {divide.until
          ? "A unit is done once the least number of coders give the same answer, or the most coders coded it."
          : "A unit is done once the least number of coders coded it. When no unit needs more, coders get units up to the most."}
      </p>
      {divide.until && (
        <AgreementQuestions
          chosen={divide.until.questions}
          candidates={candidates}
          onChange={(questions) => set({ until: { ...divide.until!, questions } })}
        />
      )}
      <PriorityPicker divide={divide} set={set} />
    </div>
  );
}

type Set = (next: Partial<Divide>) => void;
const numberInput = "h-8 w-full text-xs";

/** The row of units per coder (per part of the study). */
function UnitsPerCoder({ divide, set }: { divide: Divide; set: Set }) {
  const { min, max } = divide.unitsPerCoder ?? {};
  return (
    <>
      <span className="font-semibold">Units per coder</span>
      <Input
        type="number"
        min={1}
        className={numberInput}
        aria-label="Min units per coder"
        title="While a coder has fewer, they also get units past the most coders per unit, as long as coders don't agree on them yet"
        value={min ?? ""}
        placeholder="none"
        onChange={(e) => set({ unitsPerCoder: range(numberOrUndefined(e.target.value), max) })}
      />
      <Input
        type="number"
        min={1}
        className={numberInput}
        aria-label="Max units per coder"
        value={max ?? ""}
        placeholder="no limit"
        onChange={(e) => set({ unitsPerCoder: range(min, numberOrUndefined(e.target.value)) })}
      />
    </>
  );
}

/** The row of coders per unit: how many code it, or how many must agree. */
function CodersPerUnit({ divide, candidates, set }: { divide: Divide; candidates: AgreementCandidate[]; set: Set }) {
  const until = divide.until;
  const needed = until ? until.agree : (divide.codersPerUnit?.min ?? 1);
  const maxCoders = divide.codersPerUnit?.max;
  const usable = candidates.filter((c) => c.problem === null);
  const switchTo = (agree: boolean) => {
    const n = Math.max(2, needed);
    if (agree)
      // Agreement needs room for disagreement: at most is above the agreeing coders
      set({
        until: { agree: n, questions: usable.length > 0 ? [usable[0]!.question] : [] },
        codersPerUnit: { max: maxCoders === undefined || maxCoders < n ? Math.max(3, n + 1) : maxCoders },
      });
    else set({ until: undefined, codersPerUnit: range(needed, maxCoders) });
  };
  return (
    <>
      <select
        className={selectClass}
        aria-label="Each unit is coded until"
        value={until ? "agree" : "coders"}
        onChange={(e) => switchTo(e.target.value === "agree")}
      >
        <option value="coders">Coders per unit</option>
        <option value="agree" disabled={usable.length === 0 && !until}>
          Coders who agree
        </option>
      </select>
      <Input
        type="number"
        min={until ? 2 : 1}
        className={numberInput}
        aria-label={until ? "Coders who must agree" : "Coders per unit"}
        value={needed}
        onChange={(e) => {
          const n = Number(e.target.value) || 1;
          // The most coders can't be below the number needed: it follows upwards.
          const max = maxCoders !== undefined && maxCoders < n ? n : maxCoders;
          if (until) set({ until: { ...until, agree: n }, codersPerUnit: range(undefined, max) });
          else set({ codersPerUnit: range(n, max) });
        }}
      />
      <Input
        type="number"
        min={1}
        className={numberInput}
        aria-label="Max coders per unit"
        value={maxCoders ?? ""}
        placeholder={until ? "required" : "= at least"}
        onChange={(e) =>
          set({
            codersPerUnit: range(until ? undefined : divide.codersPerUnit?.min, numberOrUndefined(e.target.value)),
          })
        }
      />
    </>
  );
}

type Priority = NonNullable<Divide["priority"]>;

/** The orders units can be handed out in (contracts `DivideSchema` `priority`), the default first. */
const PRIORITIES: { value: Priority; label: string; text: string }[] = [
  {
    value: "batch",
    label: "Rolling batch",
    text: "Coders work on a batch of units at a time; a finished unit makes room for the next.",
  },
  { value: "cover", label: "Cover all units first", text: "Every unit gets a first coder before any gets a second." },
  { value: "saturate", label: "Finish units first", text: "Units are finished one by one, by the first coders." },
];

/** The priority, with the units in a batch for a rolling batch. */
function PriorityPicker({ divide, set }: { divide: Divide; set: Set }) {
  const priority = divide.priority ?? "batch";
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1 font-semibold">Priority</legend>
      {PRIORITIES.map((p) => (
        <label key={p.value} className="flex items-start gap-2">
          <input
            type="radio"
            name="priority"
            className="mt-0.5"
            checked={priority === p.value}
            onChange={() => set({ priority: p.value, batchSize: undefined })}
          />
          <span>
            <span className="font-semibold">{p.label}</span>: {p.text}
          </span>
        </label>
      ))}
      {priority === "batch" && (
        <label className="ml-5 flex items-center gap-2">
          Units in a batch
          <Input
            type="number"
            min={1}
            className="h-8 w-20 text-xs"
            value={divide.batchSize ?? ""}
            placeholder={String(DEFAULT_BATCH_SIZE)}
            onChange={(e) => set({ batchSize: numberOrUndefined(e.target.value) })}
          />
        </label>
      )}
    </fieldset>
  );
}

/**
 * The questions coders agree on: one per loop at most. The simple case is
 * one loop. With parts, a part's units are drawn in the first loop that
 * goes through it, so each part counts the question chosen there.
 */
function AgreementQuestions({
  chosen,
  candidates,
  onChange,
}: {
  chosen: string[];
  candidates: AgreementCandidate[];
  onChange: (questions: string[]) => void;
}) {
  const loops = [...new Set(candidates.map((c) => c.loop))];
  const pick = (loop: string, question: string) => {
    const others = chosen.filter((q) => candidates.find((c) => c.question === q)?.loop !== loop);
    onChange(question ? [...others, question] : others);
  };
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1 font-semibold">Agree on</legend>
      <p className="text-[11px] text-muted-foreground">
        The question coders must give the same answer to. With one unit loop, choose its question. With parts in several
        loops, each part counts the question of the first loop that shows it.
      </p>
      {loops.map((loop) => {
        const inLoop = candidates.filter((c) => c.loop === loop);
        const value = inLoop.find((c) => chosen.includes(c.question))?.question ?? "";
        return (
          <label key={loop} className="flex items-center gap-2">
            <span className="font-mono">{loop}</span>
            <select
              className={selectClass}
              aria-label={`Agreement question in ${loop}`}
              value={value}
              onChange={(e) => pick(loop, e.target.value)}
            >
              <option value="">(none)</option>
              {inLoop.map((c) => (
                <option
                  key={c.question}
                  value={c.question}
                  disabled={c.problem !== null}
                  title={c.problem ?? undefined}
                >
                  {c.question}
                  {c.problem ? " (can't)" : ""}
                </option>
              ))}
            </select>
          </label>
        );
      })}
      {chosen
        .filter((q) => !candidates.some((c) => c.question === q))
        .map((q) => (
          <p key={q} className="text-destructive">
            &apos;{q}&apos; is not a question in a unit loop any more.
          </p>
        ))}
    </fieldset>
  );
}
