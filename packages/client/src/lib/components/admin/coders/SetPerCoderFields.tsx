import type { ReactNode } from "react";
import { TEST_SET_TYPES, type TestSetType } from "@annotinder/contracts";
import type { CoderLine } from "../../../admin/coderLines";
import type { CoderSetChoices } from "../../../admin/coderSet";
import { TEST_LABELS } from "../../../admin/setKinds";
import { Input } from "@/components/ui/input";
import { HelpButton } from "../../../help/HelpButton";
import { Textarea } from "@/components/ui/textarea";

/** A change to the form's numbers. */
type Change = (patch: Partial<CoderSetChoices>) => void;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The coders: email addresses, one per line; what was read shows below. */
export function CoderEmailsField({
  text,
  lines,
  onChange,
}: {
  text: string;
  lines: readonly CoderLine[];
  onChange: (text: string) => void;
}) {
  const fresh = lines.filter((l) => l.error === null && l.coder === null).length;
  const errors = lines.filter((l) => l.error !== null);
  return (
    <label className="flex flex-col gap-1 text-xs font-semibold">
      <span className="flex items-center gap-1">
        Coders
        <HelpButton label="About the coders">
          Email addresses, one per line, optionally with a name after a comma. A new address makes a new coder when you
          save. A coder whose address you remove gets no units, but stays a coder of the study.
        </HelpButton>
      </span>
      <Textarea
        rows={5}
        value={text}
        onChange={(e) => onChange(e.target.value)}
        placeholder={"anna@uni.nl\nbob@uni.nl, Bob de Vries"}
        className="font-mono text-xs font-normal"
      />
      <span className="font-normal text-muted-foreground">
        {plural(lines.length - errors.length, "coder")}
        {fresh > 0 && `, ${fresh} new`}
      </span>
      {errors.map((l) => (
        <span key={l.line} className="font-normal text-destructive">
          Line {l.line}: {l.error}
        </span>
      ))}
    </label>
  );
}

/** A whole number with a label and, optionally, an explanation. */
export function NumberField({
  label,
  value,
  min = 0,
  info,
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  info?: ReactNode;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-xs font-semibold">
      <span className="w-44">{label}</span>
      <Input
        type="number"
        aria-label={label}
        min={min}
        className="h-8 w-20 text-xs font-normal"
        value={value}
        onChange={(e) => onChange(Math.max(min, Math.floor(Number(e.target.value))))}
      />
      {info && <HelpButton label={`About ${label.toLowerCase()}`}>{info}</HelpButton>}
    </label>
  );
}

/** The test units per type: the current number, and the number to have (while they aren't kept). */
export function TestUnitsField({
  choices,
  current,
  onChange,
}: {
  choices: CoderSetChoices;
  current: Record<TestSetType, number>;
  onChange: Change;
}) {
  const setCount = (type: TestSetType, n: number) => onChange({ testCounts: { ...choices.testCounts, [type]: n } });
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="flex items-center gap-1 text-xs font-semibold">
        Test units
        <HelpButton label="About test units">
          Units every coder codes, besides their own. Units everyone codes are for comparing coders (agreement).
          Practice units give coders feedback on the correct answers; gold units check those answers without coders
          noticing. Practice and gold units need a column <span className="font-mono">answer_&lt;question&gt;</span> in
          the units.
        </HelpButton>
      </legend>
      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={choices.keepTests}
          onChange={(e) => onChange({ keepTests: e.target.checked, testCounts: current })}
        />
        Keep the current test units
      </label>
      {TEST_SET_TYPES.map((type) => (
        <label key={type} className="flex items-center gap-2 text-xs">
          <span className="w-32">{TEST_LABELS[type]}</span>
          <span className="w-16 text-muted-foreground">now {current[type]}</span>
          <Input
            type="number"
            aria-label={TEST_LABELS[type]}
            min={0}
            disabled={choices.keepTests}
            className="h-8 w-20 text-xs"
            value={choices.keepTests ? current[type] : choices.testCounts[type]}
            onChange={(e) => setCount(type, Math.max(0, Math.floor(Number(e.target.value))))}
          />
        </label>
      ))}
      {!choices.keepTests && (
        <span className="text-[11px] text-muted-foreground">
          Units are added or removed at random; the other test units stay.
        </span>
      )}
    </fieldset>
  );
}
