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
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import {
  useDesignVersionQuery,
  useDesignVersionsQuery,
  useDistributionMutation,
  useDistributionQuery,
} from "../../../admin/queries";
import { canonicalJson } from "../../../design/jsonFormat";
import { HelpButton } from "../../../help/HelpButton";
import { openHelp } from "../../../help/helpStore";
import { Button } from "@/components/ui/button";
import { DivideEditor } from "./DivideEditor";

/** The choices, in order, with what each means. */
const MODES: { mode: DistributionMode; label: string; text: string; expertOnly?: boolean }[] = [
  { mode: "all", label: "All units", text: "Every coder gets every unit of each unit loop." },
  {
    mode: "own",
    label: "Their own units",
    text: "Each coder gets the units of their coder set. A coder without one can't start.",
    expertOnly: true,
  },
  {
    mode: "divided",
    label: "Divided while coding",
    text: "Coders draw units from a queue while they code, until each unit has enough coders.",
  },
];

/** A divided distribution's numbers when one is first chosen: one coder per unit. */
const NEW_DIVIDE: Distribution = { mode: "divided", divide: { codersPerUnit: { min: 1 } } };

/**
 * Which units each coder gets (contracts `DistributionSchema`): a study
 * setting, saved as a draft that deploying applies.
 */
export function DistributionSection({ client, kind }: { client: ResearcherApi; kind: CoderKind }) {
  const data = useDistributionQuery(client).data;
  if (!data) return null;
  return (
    <section data-guide="distribution" className="flex flex-col gap-3">
      <h2 className="flex items-center gap-1.5 text-lg font-medium">
        Which units coders get <HelpButton topic="unit-distribution" label="Help: which units coders get" />
      </h2>
      {/* A new saved draft starts the form afresh */}
      <DistributionForm key={canonicalJson(data.draft)} client={client} kind={kind} data={data} />
    </section>
  );
}

/** The mode choice and a divided distribution's numbers, saved together. */
function DistributionForm({
  client,
  kind,
  data,
}: {
  client: ResearcherApi;
  kind: CoderKind;
  data: DistributionResponse;
}) {
  const save = useDistributionMutation(client);
  const items = useLatestItems(client);
  const candidates = useMemo(() => agreementCandidates(items), [items]);
  const [draft, setDraft] = useState<Distribution>(data.draft);
  const changed = canonicalJson(draft) !== canonicalJson(data.draft);
  const undeployed = !changed && canonicalJson(data.draft) !== canonicalJson(data.deployed);
  const problems = distributionProblems(draft, items, kind);
  const withoutAgreement = loopsWithoutAgreement(draft, items);
  const choose = (mode: DistributionMode) =>
    setDraft(mode === "divided" ? (data.draft.mode === "divided" ? data.draft : NEW_DIVIDE) : { mode });

  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <div role="radiogroup" aria-label="Which units coders get" className="flex flex-col gap-2">
        {MODES.filter((m) => !m.expertOnly || kind === "expert").map((m) => (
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
      <p className="text-xs text-muted-foreground">
        An experiment that selects units narrows this: a coder only gets the units of their condition. To give groups of
        coders their own units, see{" "}
        <button type="button" className="text-primary hover:underline" onClick={() => openHelp("own-units")}>
          Giving each coder their own units
        </button>
        .
      </p>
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
      <div className="flex items-center gap-3">
        <Button size="sm" disabled={!changed || save.isPending} onClick={() => save.mutate(draft)}>
          Save
        </Button>
        {changed && (
          <Button size="sm" variant="ghost" onClick={() => setDraft(data.draft)}>
            Undo
          </Button>
        )}
        {undeployed && <span className="text-xs text-muted-foreground">Saved; deploy to apply it.</span>}
      </div>
    </div>
  );
}

/** The latest design version's items (the draft design), or none while it loads. */
function useLatestItems(client: ResearcherApi): readonly unknown[] {
  const versions = useDesignVersionsQuery(client).data;
  const latest = useDesignVersionQuery(client, versions?.at(-1)?.id ?? null).data;
  return useMemo(() => (latest ? designItems(latest) : []), [latest]);
}
