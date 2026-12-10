import { useMemo, useState } from "react";
import {
  agreementCandidates,
  designItems,
  distributionProblems,
  loopsWithoutAgreement,
  type CoderKind,
  type Distribution,
  type DistributionMode,
  type DistributionResponse,
  type DesignVersion,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import {
  useDesignVersionQuery,
  useDesignVersionsQuery,
  useDeploymentQuery,
  useDistributionMutation,
  useDistributionQuery,
} from "../../../admin/queries";
import { canonicalJson } from "../../../design/jsonFormat";
import { HelpButton } from "../../../help/HelpButton";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DivideEditor } from "./DivideEditor";
import { UnitsByCondition } from "./UnitsByCondition";
import { distributionSummary, modesFor } from "./distributionText";

/** A divided distribution's numbers when one is first chosen: one coder per unit. */
const NEW_DIVIDE: Distribution = { mode: "divided", divide: { codersPerUnit: { min: 1 } } };

/**
 * Which units each coder gets (contracts `DistributionSchema`): a study
 * setting, saved as a draft that deploying applies. One line, and a dialog
 * to change it.
 */
export function DistributionSection({ client, kind }: { client: ResearcherApi; kind: CoderKind }) {
  const data = useDistributionQuery(client).data;
  const deployed = !!useDeploymentQuery(client).data;
  const [open, setOpen] = useState(false);
  if (!data) return null;
  const undeployed = canonicalJson(data.draft) !== canonicalJson(data.deployed);
  return (
    <section data-guide="distribution" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="font-medium">Unit distribution:</span>
      <span>{distributionSummary(data.draft)}</span>
      <Button variant="outline" size="sm" className="h-7" onClick={() => setOpen(true)}>
        Change
      </Button>
      <HelpButton topic="unit-distribution" label="Help: unit distribution" />
      {undeployed && deployed && <span className="text-xs text-muted-foreground">Saved; deploy to apply it.</span>}
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(false)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Unit distribution</DialogTitle>
              <DialogDescription>Which units each coder gets.</DialogDescription>
            </DialogHeader>
            <DistributionForm
              client={client}
              kind={kind}
              data={data}
              deployed={deployed}
              onDone={() => setOpen(false)}
            />
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}

/** The mode choice and a divided distribution's numbers, saved together. */
function DistributionForm({
  client,
  kind,
  data,
  deployed,
  onDone,
}: {
  client: ResearcherApi;
  kind: CoderKind;
  data: DistributionResponse;
  /** The study is deployed: changing the mode says what happens to the units. */
  deployed: boolean;
  onDone: () => void;
}) {
  const save = useDistributionMutation(client);
  const latest = useLatestVersion(client);
  const items = useMemo(() => (latest ? designItems(latest) : []), [latest]);
  const candidates = useMemo(() => agreementCandidates(items), [items]);
  const [draft, setDraft] = useState<Distribution>(data.draft);
  const changed = canonicalJson(draft) !== canonicalJson(data.draft);
  const problems = distributionProblems(draft, items, kind);
  const withoutAgreement = loopsWithoutAgreement(draft, items);
  const choose = (mode: DistributionMode) =>
    setDraft(mode === "divided" ? (data.draft.mode === "divided" ? data.draft : NEW_DIVIDE) : { mode });

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div role="radiogroup" aria-label="Unit distribution" className="flex flex-col gap-2">
        {modesFor(kind).map((m) => (
          <label key={m.mode} className="flex items-start gap-2">
            <input
              type="radio"
              name="distribution"
              className="mt-1"
              checked={draft.mode === m.mode}
              onChange={() => choose(m.mode)}
            />
            <span>
              <span className="font-medium">{m.label}</span>
              <span className="block text-xs text-muted-foreground">{m.text}</span>
            </span>
          </label>
        ))}
      </div>
      {draft.mode === "divided" && (
        <DivideEditor
          divide={draft.divide}
          candidates={candidates}
          onChange={(divide) => setDraft({ mode: "divided", divide })}
        />
      )}
      <UnitsByCondition client={client} latest={latest} />
      {deployed && data.deployed && draft.mode !== data.deployed.mode && (
        <p className="rounded-md border border-amber-500/50 bg-amber-500/10 p-2 text-xs">
          The study is deployed. Answers given stay; units nobody coded yet are handed out the new way after the next
          deploy.
        </p>
      )}
      {problems.map((p) => (
        <p key={p} className="text-xs text-destructive">
          {p}
        </p>
      ))}
      {withoutAgreement.length > 0 && draft.mode === "divided" && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          {withoutAgreement.map((l) => `'${l}'`).join(", ")}: the first loop through its units, without a question to
          agree on. There a unit is done once {draft.divide.until?.agree} coders coded it, agreeing or not.
        </p>
      )}
      {save.error && <p className="text-xs text-destructive">{save.error.message}</p>}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button
          size="sm"
          disabled={!changed || problems.length > 0 || save.isPending}
          onClick={() => save.mutate(draft, { onSuccess: onDone })}
        >
          Save
        </Button>
      </div>
    </div>
  );
}

/** The latest design version (the draft design), or null without one (or while it loads). */
function useLatestVersion(client: ResearcherApi): DesignVersion | null {
  const versions = useDesignVersionsQuery(client).data;
  return useDesignVersionQuery(client, versions?.at(-1)?.id ?? null).data ?? null;
}
