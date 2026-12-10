import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import type { CoderResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { coderEmailsText, coderKey, readCoderLines, type CoderLine } from "../../../admin/coderLines";
import {
  coderSetProblem,
  currentTestCounts,
  initialChoices,
  planCoderSet,
  type CoderSetChoices,
  type CoderSetInput,
  type CoderSetPlan,
} from "../../../admin/coderSet";
import { codersOfKind } from "../../../admin/codersTable";
import { useCoderUnitsQuery, useCodersQuery, useSetGroupsQuery, useUnitsQuery } from "../../../admin/queries";
import { Button } from "@/components/ui/button";
import { CoderEmailsField, NumberField, TestUnitsField } from "./SetPerCoderFields";
import { useSaveSetPerCoder } from "./useSaveSetPerCoder";

/**
 * "A set per coder" (docs/client.md §7, "Coders"): one form that divides
 * the units over the coders, as the units' coder set. Saving writes the
 * draft; deploying applies it. Without units, it says to upload them.
 */
export function SetPerCoderForm({ client, onOpenUnits }: { client: ResearcherApi; onOpenUnits: () => void }) {
  const units = useUnitsQuery(client).data;
  const groups = useSetGroupsQuery(client).data;
  const coders = useCodersQuery(client).data?.coders;
  const seen = useCoderUnitsQuery(client).data;
  if (!units || !groups || !coders || !seen) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (units.length === 0)
    return (
      <p data-guide="set-per-coder" className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        To give each coder a set of units, the study needs units first.{" "}
        <button type="button" className="text-primary underline" onClick={onOpenUnits}>
          Upload units on the Units page
        </button>
      </p>
    );
  const input: CoderSetInput = {
    unitIds: units.map((u) => u.id),
    groups,
    coded: new Map(seen.coders.map((c) => [c.coder, c.coded])),
  };
  return <SetForm client={client} input={input} coders={coders} />;
}

function SetForm({
  client,
  input,
  coders,
}: {
  client: ResearcherApi;
  input: CoderSetInput;
  coders: readonly CoderResponse[];
}) {
  const [text, setText] = useState(() => coderEmailsText(codersOfKind(coders, "expert")));
  const [choices, setChoices] = useState<CoderSetChoices>(() => initialChoices(input));
  const [saved, setSaved] = useState(false);
  const change = (patch: Partial<CoderSetChoices>) => {
    setChoices((c) => ({ ...c, ...patch }));
    setSaved(false);
  };
  const lines = useMemo(() => readCoderLines(text, coders), [text, coders]);
  const valid = lines.filter((l) => l.error === null);
  const keys = valid.map(coderKey);
  const problem = lines.some((l) => l.error !== null)
    ? "Fix the coders' lines first."
    : coderSetProblem(input, keys.length, choices);
  const plan = planCoderSet(input, keys, choices);
  const save = useSaveSetPerCoder(client, input.groups);

  return (
    <section
      aria-label="A set per coder"
      data-guide="set-per-coder"
      className="flex flex-col gap-3 rounded-lg border border-border p-4"
    >
      <CoderEmailsField
        text={text}
        lines={lines}
        onChange={(t) => {
          setText(t);
          setSaved(false);
        }}
      />
      <NumberField
        label="Coders per unit"
        min={1}
        value={choices.perUnit}
        info="How many coders get each unit. 1: no overlap between coders."
        onChange={(perUnit) => change({ perUnit })}
      />
      <TestUnitsField choices={choices} current={currentTestCounts(input.groups)} onChange={change} />
      <NumberField
        label="Units without a coder"
        value={choices.leaveOpen}
        info="Units nobody gets yet. You can give them out later, for instance to the coder who finishes first."
        onChange={(leaveOpen) => change({ leaveOpen })}
      />
      {problem ? (
        <p className="text-xs text-destructive">{problem}</p>
      ) : (
        <p className="text-xs text-muted-foreground">{planSummary(valid, plan)}</p>
      )}
      {save.error && <p className="text-xs text-destructive">{save.error.message}</p>}
      <div className="flex items-center gap-3">
        <Button
          size="sm"
          disabled={problem !== null || save.saving}
          onClick={() => void save.save(valid, plan).then(setSaved)}
        >
          {save.saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Save the sets
        </Button>
        {saved && <span className="text-xs text-muted-foreground">Saved; deploy to apply it.</span>}
      </div>
    </section>
  );
}

/** What saving does, in a sentence. */
function planSummary(lines: readonly CoderLine[], plan: CoderSetPlan): string {
  const sizes = plan.sets.map((s) => s.unitIds.length);
  const min = Math.min(...sizes);
  const max = Math.max(...sizes);
  const each = min === max ? `${min}` : `${min}–${max}`;
  const parts = [`${lines.length} coder${lines.length === 1 ? "" : "s"}, each with ${each} units`];
  if (plan.open > 0) parts.push(`${plan.open} units without a coder`);
  if (plan.kept > 0) parts.push(`coders keep the ${plan.kept} units they coded`);
  return `${parts.join("; ")}. The other units are divided anew, at random.`;
}
