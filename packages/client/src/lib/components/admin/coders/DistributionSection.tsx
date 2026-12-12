import { useMemo, useState } from "react";
import {
  agreementCandidates,
  designItems,
  distributionProblems,
  DistributionSchema,
  loopsWithoutAgreement,
  ownUnitsProblem,
  type Distribution,
  type DistributionWrite,
  type Join,
  type DistributionMode,
  type DistributionResponse,
  type DesignVersion,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import {
  useCoderChangesQuery,
  useCodersQuery,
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
import { CoderChangeNote } from "./CoderChangeNote";
import { distributionSummary, MODES, otherWay } from "./distributionText";
import { ExistingCodersDialog } from "./ExistingCodersDialog";
import { useSaveWithChoice } from "./useSaveWithChoice";

/** A distribution as the form holds it: a divided one may lack its order yet. */
type DistributionDraft = Exclude<Distribution, { mode: "divided" }> | { mode: "divided"; divide: DivideDraft };

/** A divided distribution's numbers when one is first chosen: one coder per unit, the order still to choose. */
const NEW_DIVIDE: DistributionDraft = { mode: "divided", divide: { codersPerUnit: { min: 1 } } };

/**
 * Which units each coder gets (contracts `DistributionSchema`): a study
 * setting, saved as a draft that deploying applies, and what coders who
 * join get. One line, and a dialog to change it. A study without units has
 * nothing to distribute, and says so.
 */
export function DistributionSection({ client }: { client: ResearcherApi }) {
  const data = useDistributionQuery(client).data;
  const units = useUnitsQuery(client).data;
  const deployed = !!useDeploymentQuery(client).data;
  const coders = useCodersQuery(client).data?.coders ?? [];
  const change = useCoderChangesQuery(client).data?.distribution;
  const [open, setOpen] = useState(false);
  const saving = useSaveDistribution(client, () => setOpen(false));
  if (!data) return null;
  if (units?.length === 0)
    return (
      <p data-guide="distribution" className="text-sm text-muted-foreground">
        This study has no units: every coder answers the questions.
      </p>
    );
  const undeployed = canonicalJson(data.draft) !== canonicalJson(data.deployed);
  const to = (saving.asking ?? data.draft).mode;
  return (
    <section data-guide="distribution" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="font-medium">Unit distribution:</span>
      <span>{distributionSummary(data.draft)}</span>
      <Button variant="outline" size="sm" className="h-7" onClick={() => setOpen(true)}>
        Change
      </Button>
      <HelpButton topic="unit-distribution" label="Help: unit distribution" />
      {undeployed && deployed && <span className="text-xs text-muted-foreground">Saved; deploy to apply it.</span>}
      <CoderChangeNote
        change={change}
        about={{ setting: "distribution", from: otherWay(coders, data.draft.mode), to: data.draft.mode }}
        onChoose={(asked) => saving.ask(data.draft, asked)}
      />
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(false)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Unit distribution</DialogTitle>
              <DialogDescription>
                {coders.length > 0
                  ? "Which units each coder gets who joins from now on. A coder who is in keeps their way."
                  : "Which units each coder gets."}
              </DialogDescription>
            </DialogHeader>
            <DistributionForm
              client={client}
              data={data}
              deployed={deployed}
              busy={saving.busy}
              error={saving.question ? null : saving.error}
              onSave={saving.save}
              onCancel={() => setOpen(false)}
            />
          </DialogContent>
        </Dialog>
      )}
      {saving.question && (
        <ExistingCodersDialog
          change={saving.question}
          about={{ setting: "distribution", from: otherWay(coders, to), to }}
          busy={saving.busy}
          error={saving.error}
          onChoose={saving.answer}
          onCancel={saving.cancel}
        />
      )}
    </section>
  );
}

/** Saves the draft distribution, with the answer about coders who are in when the server asks for one. */
function useSaveDistribution(client: ResearcherApi, onSaved: () => void) {
  const save = useDistributionMutation(client);
  return useSaveWithChoice<Distribution>((distribution, answer) => {
    const body: DistributionWrite = { distribution, ...answer };
    return save.mutateAsync(body);
  }, onSaved);
}

/** The mode choice and a divided distribution's numbers, saved together. */
function DistributionForm({
  client,
  data,
  deployed,
  busy,
  error,
  onSave,
  onCancel,
}: {
  client: ResearcherApi;
  data: DistributionResponse;
  /** The study is deployed: changing the mode says who gets units the new way. */
  deployed: boolean;
  busy: boolean;
  error: string | null;
  onSave: (distribution: Distribution) => void;
  onCancel: () => void;
}) {
  const join = useDraftJoin(client) ?? null;
  const latest = useLatestVersion(client);
  const items = useMemo(() => (latest ? designItems(latest) : []), [latest]);
  const candidates = useMemo(() => agreementCandidates(items), [items]);
  const units = useUnitsQuery(client).data?.length;
  const [draft, setDraft] = useState<DistributionDraft>(data.draft);
  const changed = canonicalJson(draft) !== canonicalJson(data.draft);
  const parsed = DistributionSchema.safeParse(draft);
  const problems = parsed.success
    ? distributionProblems(parsed.data, items, join)
    : [...new Set(parsed.error.issues.map((i) => i.message))];
  const withoutAgreement = parsed.success ? loopsWithoutAgreement(parsed.data, items) : [];
  const choose = (mode: DistributionMode) =>
    setDraft(mode === "divided" ? (data.draft.mode === "divided" ? data.draft : NEW_DIVIDE) : { mode });

  return (
    <div className="flex flex-col gap-3 text-sm">
      <ModeChoice mode={draft.mode} join={join} onChoose={choose} />
      {draft.mode === "divided" && (
        <DivideEditor
          divide={draft.divide}
          candidates={candidates}
          units={units}
          onChange={(divide) => setDraft({ mode: "divided", divide })}
        />
      )}
      <UnitsByCondition client={client} latest={latest} />
      {deployed && data.deployed && draft.mode !== data.deployed.mode && (
        <p className="rounded-md border border-amber-500/50 bg-amber-500/10 p-2 text-xs">
          The study is deployed. After the next deploy, coders who join get units the new way; answers given stay.
        </p>
      )}
      {draft.mode !== "own" &&
        problems.map((p) => (
          <p key={p} className="text-xs text-destructive">
            {p}
          </p>
        ))}
      {withoutAgreement.length > 0 && draft.mode === "divided" && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          {withoutAgreement.map((l) => `'${l}'`).join(", ")}: the first unit questions through their units, without a
          question to agree on. There a unit is done once {draft.divide.until?.agree} coders coded it, agreeing or not.
        </p>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={!changed || !parsed.success || problems.length > 0 || busy}
          onClick={() => parsed.success && onSave(parsed.data)}
        >
          Save
        </Button>
      </div>
    </div>
  );
}

/**
 * The three ways as radio buttons. A set per coder is offered only when
 * coders sign in and can't sign up (`ownUnitsProblem`): otherwise it says why not.
 */
function ModeChoice({
  mode,
  join,
  onChoose,
}: {
  mode: DistributionMode;
  join: Join | null;
  onChoose: (mode: DistributionMode) => void;
}) {
  const noSets = ownUnitsProblem(join);
  return (
    <div role="radiogroup" aria-label="Unit distribution" className="flex flex-col gap-2">
      {MODES.map((m) => {
        const problem = m.mode === "own" ? noSets : null;
        return (
          <label key={m.mode} className="flex items-start gap-2">
            <input
              type="radio"
              name="distribution"
              className="mt-1"
              checked={mode === m.mode}
              disabled={problem !== null && mode !== m.mode}
              onChange={() => onChoose(m.mode)}
            />
            <span>
              <span className="font-medium">{m.label}</span>
              <span className="block text-xs text-muted-foreground">{m.text}</span>
              {problem && <span className="block text-xs text-destructive">{problem}.</span>}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** The latest design version (the draft design), or null without one (or while it loads). */
function useLatestVersion(client: ResearcherApi): DesignVersion | null {
  const versions = useDesignVersionsQuery(client).data;
  return useDesignVersionQuery(client, versions?.at(-1)?.id ?? null).data ?? null;
}
