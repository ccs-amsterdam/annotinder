import {
  CONDITION_SET,
  withConditionSetGroups,
  type AnyVariableType,
  type SetGroupResponse,
  type UrlParam,
} from "@annotinder/contracts";
import { HelpButton } from "../../../help/HelpButton";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { ConditionsEditor } from "./ConditionsEditor";
import { MakeSetColumnButton } from "../units/SplitIntoSets";
import { ToggleChip } from "./ToggleChip";

type ExperimentVariable = Extract<AnyVariableType, { type: "experiment" }>;

/** What an experiment's form needs of the study: the units' role columns, the Study entry's URL parameters. */
export interface ExperimentContext {
  groups: SetGroupResponse[];
  urlParams: UrlParam[];
  /** To make a condition set (absent: not offered). */
  client?: ResearcherApi;
  /** The condition sets other Random groups in the design link (a set is linked once at most). */
  takenSets?: string[];
}

interface FieldsProps {
  variable: ExperimentVariable;
  experiment: ExperimentContext;
  onChange: (next: AnyVariableType) => void;
}

/** A URL parameter's values as the conditions. */
function paramOptions(param: UrlParam | undefined) {
  return (param?.values ?? []).map((pv) => ({ value: pv.value }));
}

/** The variable with this URL parameter setting its condition (none: `param` removed): its values are the conditions. */
function withParam(v: ExperimentVariable, name: string | undefined, experiment: ExperimentContext): ExperimentVariable {
  const next: ExperimentVariable = { ...v, param: name };
  if (name === undefined) delete next.param;
  const chosen = experiment.urlParams.find((p) => p.name === name);
  // The parameter's values are the groups: a group kept keeps its weight and units
  if (chosen?.values?.length)
    next.options = paramOptions(chosen).map((o) => v.options.find((kept) => kept.value === o.value) ?? o);
  return next;
}

/** The variable drawn another way: what only a balanced draw has is removed. */
function withDraw(v: ExperimentVariable, draw: ExperimentVariable["draw"]): ExperimentVariable {
  const next: ExperimentVariable = { ...v, draw };
  if (draw !== "balanced") delete next.stratify;
  return next;
}

/** The URL parameters that list values: the ones that can set a condition. */
const paramsWithValues = (experiment: ExperimentContext) =>
  experiment.urlParams.filter((p) => p.values && p.values.length > 0);

/**
 * An experiment's conditions: how they are drawn (at random or balanced),
 * whether a URL parameter can set the condition instead, what a balanced
 * draw balances within, and its groups, each with the condition set whose
 * units it gets.
 */
export function RandomConditionFields({
  variable: v,
  stratifyChoices,
  experiment = { groups: [], urlParams: [] },
  onChange,
}: {
  variable: ExperimentVariable;
  stratifyChoices: string[];
  experiment?: ExperimentContext;
  onChange: (next: AnyVariableType) => void;
}) {
  const fields = { variable: v, experiment, onChange };
  return (
    <>
      <AssignedSelect {...fields} />
      <ParamFields {...fields} />
      {v.draw === "balanced" && stratifyChoices.length > 0 && (
        <StratifyFields variable={v} choices={stratifyChoices} onChange={onChange} />
      )}
      <ConditionsEditor
        options={v.options}
        weights={v.draw === "random"}
        linkable={linkableSets(experiment)}
        onChange={(options) => onChange({ ...v, options })}
      />
      <ConditionUnitsFields {...fields} />
    </>
  );
}

/** How coders are drawn into a condition: at random, or balanced. */
function AssignedSelect({ variable: v, onChange }: FieldsProps) {
  return (
    <div className="flex flex-col gap-1">
      <label className="flex items-center gap-1 text-sm font-medium">
        Assigned
        <HelpButton label="About random groups">
          Assigned when a coder reaches this item, so earlier questions can come first (coders screened out before
          don&apos;t count). Use it as <span className="font-mono">$var.name</span>.
        </HelpButton>
      </label>
      <select
        aria-label="Assigned"
        className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        value={v.draw}
        onChange={(e) => onChange(withDraw(v, e.target.value as ExperimentVariable["draw"]))}
      >
        <option value="random">At random</option>
        <option value="balanced">Balanced (the value fewest coders have)</option>
      </select>
    </div>
  );
}

/** What to do about the URL parameters, given the ones there are and the one chosen. */
function paramHint(withValues: UrlParam[], param: UrlParam | undefined): string {
  if (withValues.length === 0)
    return "Add a URL parameter with a list of values (the conditions) in the Study entry's URL parameters.";
  if (param && !param.values?.length)
    return "This parameter lists no values: list the conditions as its values in the Study entry.";
  return "A link that carries it decides the condition. Coders without a value are drawn.";
}

/** Whether a URL parameter can set the condition instead of the draw, and which one. */
function ParamFields({ variable: v, experiment, onChange }: FieldsProps) {
  const withValues = paramsWithValues(experiment);
  const param = experiment.urlParams.find((p) => p.name === v.param);
  const on = v.param !== undefined;
  // Turned on: the first parameter that lists values (none: to choose)
  const toggle = (checked: boolean) =>
    onChange(withParam(v, checked ? (withValues[0]?.name ?? "") : undefined, experiment));
  return (
    <div className="flex flex-col gap-1">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" checked={on} onChange={(e) => toggle(e.target.checked)} />A URL parameter can set the
        condition
      </label>
      {on && (
        <select
          aria-label="URL parameter"
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          value={v.param}
          onChange={(e) => onChange(withParam(v, e.target.value, experiment))}
        >
          {!param && <option value={v.param}>{v.param ? `${v.param} (no such parameter)` : "(choose)"}</option>}
          {withValues.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name} ({(p.values ?? []).map((pv) => pv.value).join(", ")})
            </option>
          ))}
        </select>
      )}
      {on && <p className="text-xs text-muted-foreground">{paramHint(withValues, param)}</p>}
    </div>
  );
}

/** The condition sets of the units that no other Random groups link (none: the units have no condition sets). */
function linkableSets(experiment: ExperimentContext): string[] | undefined {
  const sets = experiment.groups.find((g) => g.name === CONDITION_SET)?.sets.map((s) => s.name);
  return sets?.filter((set) => !experiment.takenSets?.includes(set));
}

/**
 * The condition sets the groups get (an option's `units`, chosen per
 * group above): what a link does, and adding groups from the condition
 * sets; without condition sets, making them.
 */
function ConditionUnitsFields({ variable: v, experiment, onChange }: FieldsProps) {
  const linkable = linkableSets(experiment);
  if (!linkable)
    return experiment.client ? (
      <MakeSetColumnButton client={experiment.client} column={CONDITION_SET} groups={experiment.groups}>
        Make a condition set…
      </MakeSetColumnButton>
    ) : null;
  const options = withConditionSetGroups(v.options, linkable, experiment.takenSets);
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs text-muted-foreground">
        A coder gets the units of the condition sets their groups link, and the units without a condition set (
        <span className="font-mono">{CONDITION_SET}</span>). A group without a link gets no units of its own.
      </p>
      {options.length !== v.options.length || options.some((o, i) => o.units !== v.options[i]?.units) ? (
        <button type="button" className="self-start text-xs underline" onClick={() => onChange({ ...v, options })}>
          Add groups from the condition sets
        </button>
      ) : null}
    </div>
  );
}

/** What a balanced draw balances within: earlier questions and session values. */
function StratifyFields({
  variable: v,
  choices,
  onChange,
}: {
  variable: ExperimentVariable;
  choices: string[];
  onChange: (next: AnyVariableType) => void;
}) {
  const chosen = v.stratify ?? [];
  const toggle = (name: string) => {
    const stratify = chosen.includes(name) ? chosen.filter((n) => n !== name) : [...chosen, name];
    const next: ExperimentVariable = { ...v, stratify };
    if (stratify.length === 0) delete next.stratify;
    onChange(next);
  };
  return (
    <div className="flex flex-col gap-1">
      <label className="text-sm font-medium">Balance within groups of (optional)</label>
      <div className="flex flex-wrap gap-1">
        {[...new Set([...choices, ...chosen])].map((name) => (
          <ToggleChip key={name} on={chosen.includes(name)} onClick={() => toggle(name)}>
            {name}
          </ToggleChip>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Stratified: e.g. with gender, the options are balanced among women, and among men.
      </p>
    </div>
  );
}
