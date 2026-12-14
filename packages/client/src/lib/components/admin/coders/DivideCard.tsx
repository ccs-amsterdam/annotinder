import { useMemo, useState } from "react";
import {
  agreementCandidates,
  designItems,
  distributionDivide,
  distributionProblems,
  DistributionSchema,
  loopsWithoutAgreement,
  type DesignVersion,
  type Distribution,
  type Divide,
} from "@annotinder/contracts";
import { errorText, type ResearcherApi } from "../../../api/httpResearcherApi";
import {
  useDeploymentQuery,
  useDeploymentStatusQuery,
  useDesignVersionQuery,
  useDesignVersionsQuery,
  useDistributionMutation,
  useDistributionQuery,
  useDraftJoin,
  useUnitsQuery,
} from "../../../admin/queries";
import { canonicalJson } from "../../../design/jsonFormat";
import { HelpButton } from "../../../help/HelpButton";
import { Button } from "@/components/ui/button";
import { DivideEditor } from "./DivideEditor";
import { queueProgressText } from "./distributionText";

/**
 * The numbers of units that still need coders (contracts `DivideSchema`),
 * on the Coders page, with their progress: shown where the draft has them
 * (Settings chooses the way). Saved in the draft distribution, which
 * deploying applies; they can change while the study runs.
 */
export function DivideCard({ client }: { client: ResearcherApi }) {
  const data = useDistributionQuery(client).data;
  const divide = data && distributionDivide(data.draft);
  if (!data || !divide) return null;
  return (
    <section
      data-guide="divide-numbers"
      aria-label="Units that still need coders"
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <h3 className="flex items-center gap-1.5 text-base font-medium">
        Units that still need coders <HelpButton topic="shared-queues" label="Help: units that still need coders" />
      </h3>
      <QueueProgress client={client} divide={data.deployed && distributionDivide(data.deployed)} />
      {/* A new form when the saved numbers change, so it starts from them */}
      <DivideForm key={canonicalJson(divide)} client={client} draft={data.draft} saved={divide} />
      <DeployNote deployed={data.deployed} saved={divide} client={client} />
    </section>
  );
}

/** The numbers, saved into the draft distribution. */
function DivideForm({ client, draft, saved }: { client: ResearcherApi; draft: Distribution; saved: Divide }) {
  const join = useDraftJoin(client) ?? null;
  const items = useDraftItems(client);
  const candidates = useMemo(() => agreementCandidates(items), [items]);
  const units = useUnitsQuery(client).data?.length;
  const save = useDistributionMutation(client);
  const [divide, setDivide] = useState<Divide>(saved);
  const [error, setError] = useState<string | null>(null);
  const parsed = DistributionSchema.safeParse({ ...draft, divide });
  const problems = parsed.success
    ? distributionProblems(parsed.data, items, join)
    : [...new Set(parsed.error.issues.map((i) => i.message))];
  const withoutAgreement = parsed.success ? loopsWithoutAgreement(parsed.data, items) : [];
  const changed = canonicalJson(divide) !== canonicalJson(saved);
  const submit = async (distribution: Distribution) => {
    setError(null);
    try {
      await save.mutateAsync({ distribution });
    } catch (e) {
      setError(errorText(e));
    }
  };
  return (
    <div className="flex flex-col gap-3 text-sm">
      <DivideEditor divide={divide} candidates={candidates} units={units} onChange={setDivide} />
      {problems.map((p) => (
        <p key={p} className="text-xs text-destructive">
          {p}
        </p>
      ))}
      {withoutAgreement.length > 0 && divide.until && (
        <p className="text-xs text-amber-700 dark:text-amber-400">
          {withoutAgreement.map((l) => `'${l}'`).join(", ")}: the first unit block through its units, without a question
          to agree on. There a unit is done once {divide.until.agree} coders coded it, agreeing or not.
        </p>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" disabled={!changed} onClick={() => setDivide(saved)}>
          Undo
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

/** "Saved; deploy to apply it." while the deployed study hands out units with other numbers. */
function DeployNote({
  client,
  deployed,
  saved,
}: {
  client: ResearcherApi;
  deployed: Distribution | null;
  saved: Divide;
}) {
  const live = !!useDeploymentQuery(client).data;
  const applied = deployed && distributionDivide(deployed);
  if (!live || canonicalJson(applied ?? null) === canonicalJson(saved)) return null;
  return <p className="text-xs text-muted-foreground">Saved; deploy to apply it.</p>;
}

/** Per queue of the deployed study (with its numbers, `divide`): how many units have their least coders, and the most. */
function QueueProgress({ client, divide }: { client: ResearcherApi; divide: Divide | null | undefined }) {
  const live = !!useDeploymentQuery(client).data;
  const sources = useDeploymentStatusQuery(client, live && !!divide).data?.sources ?? [];
  const queues = sources.filter((s) => s.queue === "shared");
  if (!divide || queues.length === 0) return null;
  return (
    <ul className="flex flex-col gap-0.5 text-sm">
      {queues.map((q) => (
        <li key={`${q.loop}/${q.set}`}>
          {queues.length > 1 && `${q.title}: `}
          {queueProgressText(q, divide)}
        </li>
      ))}
    </ul>
  );
}

/** The draft design's items (empty without one, or while it loads). */
function useDraftItems(client: ResearcherApi): unknown[] {
  const versions = useDesignVersionsQuery(client).data;
  const latest: DesignVersion | null = useDesignVersionQuery(client, versions?.at(-1)?.id ?? null).data ?? null;
  return useMemo(() => (latest ? designItems(latest) : []), [latest]);
}
