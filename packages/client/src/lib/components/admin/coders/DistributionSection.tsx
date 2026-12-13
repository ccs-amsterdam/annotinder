import { useMemo, useState } from "react";
import {
  agreementCandidates,
  designItems,
  distributionDivide,
  distributionProblems,
  DistributionSchema,
  loopsWithoutAgreement,
  oneWayOpen,
  ownUnitsProblem,
  type Distribution,
  type Join,
  type DistributionMode,
  type DistributionResponse,
  type DesignVersion,
} from "@annotinder/contracts";
import { errorText, type ResearcherApi } from "../../../api/httpResearcherApi";
import {
  useDesignVersionQuery,
  useDesignVersionsQuery,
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
import { DivideEditor, type DivideDraft } from "./DivideEditor";
import { UnitsByCondition } from "./UnitsByCondition";
import { distributionSummary, MIXED, MODES } from "./distributionText";

/** A distribution as the form holds it: divided units may lack their order yet. */
type DistributionDraft =
  | { mode: "all" }
  | { mode: "own" }
  | { mode: "divided"; divide: DivideDraft }
  | { mode: "mixed"; divide?: DivideDraft };

/** Divided units' numbers when first chosen: one coder per unit, the order still to choose. */
const NEW_DIVIDE: DivideDraft = { codersPerUnit: { min: 1 } };

/**
 * How coders get units (contracts `DistributionSchema`), in Settings: one
 * way for every coder, or Mixed once coders are in. Saved as a draft that
 * deploying applies. One line, and a dialog to change it. A study without
 * units has nothing to distribute, and says so.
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
  const undeployed = canonicalJson(data.draft) !== canonicalJson(data.deployed);
  return (
    <section data-guide="distribution" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="font-medium">How coders get units:</span>
      <span>{distributionSummary(data.draft)}</span>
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

/** The way choice and the numbers of divided units, saved together. */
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
  const latest = useLatestVersion(client);
  const items = useMemo(() => (latest ? designItems(latest) : []), [latest]);
  const candidates = useMemo(() => agreementCandidates(items), [items]);
  const units = useUnitsQuery(client).data?.length;
  const save = useDistributionMutation(client);
  const [draft, setDraft] = useState<DistributionDraft>(data.draft);
  const [error, setError] = useState<string | null>(null);
  const changed = canonicalJson(draft) !== canonicalJson(data.draft);
  const parsed = DistributionSchema.safeParse(draft);
  const problems = parsed.success
    ? distributionProblems(parsed.data, items, join)
    : [...new Set(parsed.error.issues.map((i) => i.message))];
  const withoutAgreement = parsed.success ? loopsWithoutAgreement(parsed.data, items) : [];
  const divide = draft.mode === "divided" || draft.mode === "mixed" ? draft.divide : undefined;
  // The numbers to start from: the draft's, else the deployed ones
  const numbers = divide ?? distributionDivide(data.draft) ?? (data.deployed && distributionDivide(data.deployed));
  const choose = (mode: Distribution["mode"]) =>
    setDraft(
      mode === "divided"
        ? { mode, divide: numbers ?? NEW_DIVIDE }
        : mode === "mixed"
          ? { mode, ...(numbers && { divide: numbers }) }
          : { mode },
    );
  const setDivide = (next: DivideDraft | undefined) =>
    setDraft(
      draft.mode === "mixed" ? { mode: "mixed", ...(next && { divide: next }) } : { mode: "divided", divide: next! },
    );
  const submit = async (distribution: Distribution) => {
    setError(null);
    try {
      await save.mutateAsync({ distribution });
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
            checked={divide !== undefined}
            onChange={(e) => setDivide(e.target.checked ? (numbers ?? NEW_DIVIDE) : undefined)}
          />
          New coders can get units that still need coders (one set of numbers for all of them)
        </label>
      )}
      {divide && <DivideEditor divide={divide} candidates={candidates} units={units} onChange={setDivide} />}
      <UnitsByCondition client={client} latest={latest} />
      {draft.mode !== "own" &&
        problems.map((p) => (
          <p key={p} className="text-xs text-destructive">
            {p}
          </p>
        ))}
      {withoutAgreement.length > 0 && divide?.until && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          {withoutAgreement.map((l) => `'${l}'`).join(", ")}: the first unit questions through their units, without a
          question to agree on. There a unit is done once {divide.until.agree} coders coded it, agreeing or not.
        </p>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={!changed || !parsed.success || problems.length > 0 || save.isPending}
          onClick={() => parsed.success && void submit(parsed.data)}
        >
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

/** The latest design version (the draft design), or null without one (or while it loads). */
function useLatestVersion(client: ResearcherApi): DesignVersion | null {
  const versions = useDesignVersionsQuery(client).data;
  return useDesignVersionQuery(client, versions?.at(-1)?.id ?? null).data ?? null;
}
