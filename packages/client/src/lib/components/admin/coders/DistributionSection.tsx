import { useState } from "react";
import {
  DEFAULT_DIVIDE,
  distributionDivide,
  oneWayOpen,
  ownUnitsProblem,
  type Distribution,
  type Join,
  type DistributionMode,
  type DistributionResponse,
} from "@annotinder/contracts";
import { errorText, type ResearcherApi } from "../../../api/httpResearcherApi";
import {
  useDeploymentQuery,
  useDistributionMutation,
  useDistributionQuery,
  useDraftJoin,
  useUnitsQuery,
} from "../../../admin/queries";
import { canonicalJson } from "../../../design/jsonFormat";
import { HelpButton } from "../../../help/HelpButton";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { distributionLabel, MIXED, MODES } from "./distributionText";

/**
 * How coders get units (contracts `DistributionSchema`), in Settings: one
 * way for every coder, or Mixed once coders are in. Saved as a draft that
 * deploying applies. One line, and a dialog to change it. The numbers of
 * units that still need coders are on the Coders page (`DivideCard`). A
 * study without units has nothing to distribute, and says so.
 */
export function DistributionSection({ client }: { client: ResearcherApi }) {
  const data = useDistributionQuery(client).data;
  const units = useUnitsQuery(client).data;
  const deployed = !!useDeploymentQuery(client).data;
  const [open, setOpen] = useState(false);
  if (!data) return null;
  if (units?.length === 0)
    return (
      <p data-guide="distribution" className="text-sm text-muted-foreground">
        This study has no units: every coder answers the questions.
      </p>
    );
  // The way only: the numbers are the Coders page's (`DivideCard` says when they wait for a deploy)
  const undeployed = canonicalJson(wayOf(data.draft)) !== canonicalJson(data.deployed && wayOf(data.deployed));
  return (
    <section data-guide="distribution" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="font-medium">How coders get units:</span>
      <span>{distributionLabel(data.draft)}</span>
      {distributionDivide(data.draft) && (
        <span className="text-xs text-muted-foreground">(how many coders per unit: on the Coders page)</span>
      )}
      <Button variant="outline" size="sm" className="h-7" onClick={() => setOpen(true)}>
        Change
      </Button>
      <HelpButton topic="unit-distribution" label="Help: how coders get units" />
      {undeployed && deployed && <span className="text-xs text-muted-foreground">Saved; deploy to apply it.</span>}
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(false)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>How coders get units</DialogTitle>
              <DialogDescription>
                {data.inUse.length > 0
                  ? "Coders who are in keep their way. One way for every coder is offered only if every coder who can still continue has it; otherwise choose Mixed."
                  : "Which units each coder gets. You can change this until coders are in."}
              </DialogDescription>
            </DialogHeader>
            <DistributionForm
              client={client}
              data={data}
              onSaved={() => setOpen(false)}
              onCancel={() => setOpen(false)}
            />
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

/** The way a distribution chooses, without the numbers: the mode, and whether coders can get units that still need coders. */
const wayOf = (distribution: Distribution) => ({ mode: distribution.mode, divided: !!distributionDivide(distribution) });

/** The way choice; units that still need coders keep their numbers, or start with `DEFAULT_DIVIDE`. */
function DistributionForm({
  client,
  data,
  onSaved,
  onCancel,
}: {
  client: ResearcherApi;
  data: DistributionResponse;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const join = useDraftJoin(client) ?? null;
  const save = useDistributionMutation(client);
  const [draft, setDraft] = useState<Distribution>(data.draft);
  const [error, setError] = useState<string | null>(null);
  const changed = canonicalJson(draft) !== canonicalJson(data.draft);
  const problem = draft.mode === "own" ? ownUnitsProblem(join) : null;
  // The numbers to keep: the draft's, else the deployed ones
  const numbers =
    distributionDivide(draft) ?? distributionDivide(data.draft) ?? (data.deployed && distributionDivide(data.deployed));
  const choose = (mode: Distribution["mode"]) =>
    setDraft(
      mode === "divided"
        ? { mode, divide: numbers || DEFAULT_DIVIDE }
        : mode === "mixed"
          ? { mode, ...(numbers && { divide: numbers }) }
          : { mode },
    );
  const submit = async () => {
    setError(null);
    try {
      await save.mutateAsync({ distribution: draft });
      onSaved();
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <div className="flex flex-col gap-3 text-sm">
      <ModeChoice mode={draft.mode} join={join} inUse={data.inUse} onChoose={choose} />
      {draft.mode === "mixed" && (
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={draft.divide !== undefined}
            onChange={(e) =>
              setDraft({ mode: "mixed", ...(e.target.checked && { divide: numbers || DEFAULT_DIVIDE }) })
            }
          />
          New coders can get units that still need coders (one set of numbers for all of them, on the Coders page)
        </label>
      )}
      {problem && <p className="text-xs text-destructive">{problem}</p>}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" disabled={!changed || problem !== null || save.isPending} onClick={() => void submit()}>
          Save
        </Button>
      </div>
    </div>
  );
}

/**
 * The ways as radio buttons: the three ways for every coder, and Mixed once
 * coders are in (or while chosen). Once coders are in, one way is offered
 * only if every coder who can still continue has it (`oneWayOpen`). A set
 * per coder is offered only when coders sign in and can't sign up
 * (`ownUnitsProblem`). A way that isn't offered says why.
 */
function ModeChoice({
  mode,
  join,
  inUse,
  onChoose,
}: {
  mode: Distribution["mode"];
  join: Join | null;
  inUse: DistributionMode[];
  onChoose: (mode: Distribution["mode"]) => void;
}) {
  const noSets = ownUnitsProblem(join);
  const ways = [
    ...MODES.map((m) => ({
      ...m,
      problem: !oneWayOpen(m.mode, inUse)
        ? "Coders who are in get units another way"
        : m.mode === "own"
          ? noSets
          : null,
    })),
    ...(inUse.length > 0 || mode === "mixed" ? [{ mode: "mixed" as const, ...MIXED, problem: null }] : []),
  ];
  return (
    <div role="radiogroup" aria-label="How coders get units" className="flex flex-col gap-2">
      {ways.map((m) => (
        <label key={m.mode} className="flex items-start gap-2">
          <input
            type="radio"
            name="distribution"
            className="mt-1"
            checked={mode === m.mode}
            disabled={m.problem !== null && mode !== m.mode}
            onChange={() => onChoose(m.mode)}
          />
          <span>
            <span className="font-medium">{m.label}</span>
            <span className="block text-xs text-muted-foreground">{m.text}</span>
            {m.problem && <span className="block text-xs text-destructive">{m.problem}.</span>}
          </span>
        </label>
      ))}
    </div>
  );
}
