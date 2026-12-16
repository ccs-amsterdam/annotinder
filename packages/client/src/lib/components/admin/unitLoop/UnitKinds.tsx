import type { ReactNode } from "react";
import {
  DEFAULT_PLACEMENT,
  type DesignIssue,
  type LoopUnits,
  type Placement,
  type TestSetType,
} from "@annotinder/contracts";
import { HelpButton } from "../../../help/HelpButton";
import { includesKind, withKind, UNIT_KINDS, type UnitKind } from "../../../design/unitKinds";
import { selectClass } from "@/components/ui/select-class";
import type { AnswerKeyQuestion } from "../units/AnswerKeyDialog";
import { CheckChecks, PracticeChecks } from "./TestChecks";
import type { AnswerKeyContext } from "./helpers";

// The kinds of units a unit block shows (design/unitKinds.ts): those the
// units have, each with a checkbox (all ticked by default); a ticked kind
// of test unit with where it goes, and the right answers of practice and
// check units under their kind.

const LABELS: Record<UnitKind, string> = {
  normal: "Normal units",
  overlap: "Units everyone codes",
  practice: "Practice units",
  check: "Check units",
};

const HELP: Partial<Record<UnitKind, string>> = {
  overlap: "overlap",
  practice: "special-units",
  check: "special-units",
};

/** What the right answers under practice and check units need. */
export interface ChecksContext {
  checkable: AnswerKeyQuestion[];
  /** The units' fields: where right answers can be. */
  fields: readonly string[];
  answerKey?: AnswerKeyContext;
  /** The issues of the check's end (its message and redirect). */
  checkEndIssues: DesignIssue[];
}

/** The kinds of units there are, with how many: each to tick, with its placement and checks. */
export function UnitKinds({
  units,
  counts,
  checks,
  onChange,
}: {
  units: LoopUnits;
  counts: Record<UnitKind, number>;
  checks: ChecksContext;
  onChange: (units: LoopUnits) => void;
}) {
  const kinds = UNIT_KINDS.filter((kind) => counts[kind] > 0);
  return (
    <div className="flex flex-col gap-2">
      {kinds.map((kind) => (
        <KindRow key={kind} kind={kind} count={counts[kind]} units={units} onChange={onChange}>
          <KindChecks kind={kind} units={units} checks={checks} onChange={onChange} />
        </KindRow>
      ))}
    </div>
  );
}

/** One kind: its checkbox and count; ticked, where a test kind goes, and what goes under it. */
function KindRow({
  kind,
  count,
  units,
  onChange,
  children,
}: {
  kind: UnitKind;
  count: number;
  units: LoopUnits;
  onChange: (units: LoopUnits) => void;
  children: ReactNode;
}) {
  const included = includesKind(units, kind);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-xs font-semibold">
          <input
            type="checkbox"
            checked={included}
            onChange={(e) => onChange(withKind(units, kind, e.target.checked))}
          />
          {LABELS[kind]}
          <span className="font-mono text-[11px] font-normal text-muted-foreground">{count}</span>
        </label>
        {HELP[kind] && <HelpButton topic={HELP[kind]} label={`Help: ${LABELS[kind].toLowerCase()}`} />}
        {included && kind !== "normal" && <PlacementSelect kind={kind} units={units} onChange={onChange} />}
      </div>
      {included && children}
    </div>
  );
}

/** Where a kind of test unit goes among the normal units (contracts `PlacementSchema`; unticked: left out). */
function PlacementSelect({
  kind,
  units,
  onChange,
}: {
  kind: TestSetType;
  units: LoopUnits;
  onChange: (units: LoopUnits) => void;
}) {
  const set = (p: Placement) => {
    const next = { ...units, [kind]: p };
    if (p === DEFAULT_PLACEMENT[kind]) delete next[kind];
    onChange(next);
  };
  return (
    <select
      aria-label={`Where ${LABELS[kind].toLowerCase()} go`}
      className={`${selectClass} h-7 w-fit text-xs font-normal`}
      value={units[kind] ?? DEFAULT_PLACEMENT[kind]}
      onChange={(e) => set(e.target.value as Placement)}
    >
      <option value="before">Before the normal units</option>
      <option value="after">After the normal units</option>
      <option value="spread">Spread throughout</option>
    </select>
  );
}

/** The right answers of practice or check units, under their kind. */
function KindChecks({
  kind,
  units,
  checks,
  onChange,
}: {
  kind: UnitKind;
  units: LoopUnits;
  checks: ChecksContext;
  onChange: (units: LoopUnits) => void;
}) {
  const set = <K extends "practiceAnswers" | "checkAnswers">(key: K, value: LoopUnits[K] | undefined) => {
    const next = { ...units, [key]: value };
    if (value === undefined) delete next[key];
    onChange(next);
  };
  if (kind === "practice")
    return (
      <PracticeChecks
        check={units.practiceAnswers}
        checkable={checks.checkable}
        fields={checks.fields}
        answerKey={checks.answerKey}
        onChange={(check) => set("practiceAnswers", check)}
      />
    );
  if (kind === "check")
    return (
      <CheckChecks
        check={units.checkAnswers}
        checkable={checks.checkable}
        fields={checks.fields}
        answerKey={checks.answerKey}
        endIssues={checks.checkEndIssues}
        onChange={(check) => set("checkAnswers", check)}
      />
    );
  return null;
}
