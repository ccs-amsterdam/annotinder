import {
  DEFAULT_DIVIDE,
  distributionDivide,
  STUDY_KIND_MODES,
  type Distribution,
  type DistributionMode,
  type DistributionResponse,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { WAY_LABELS } from "../../../admin/studyKind";
import {
  useDeploymentQuery,
  useDistributionMutation,
  useDistributionQuery,
  useStudyKind,
} from "../../../admin/queries";
import { HelpButton } from "../../../help/HelpButton";

/**
 * How the coders get units, at the top of the Coders page: the two ways of
 * the study's kind (`STUDY_KIND_MODES`) as a radio, saved into the draft
 * at once (deploying applies it).
 */
export function WayChoice({ client }: { client: ResearcherApi }) {
  const kind = useStudyKind(client);
  const data = useDistributionQuery(client).data;
  const live = !!useDeploymentQuery(client).data;
  const save = useDistributionMutation(client);
  if (!kind || !data) return null;
  const choose = (mode: DistributionMode) => save.mutate({ distribution: withMode(mode, data) });
  return (
    <section data-guide="distribution" className="flex flex-col gap-1 text-sm">
      <div role="radiogroup" aria-label="How coders get units" className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="flex items-center gap-1.5 font-medium">
          How coders get units <HelpButton topic="coders-and-progress" label="Help: how coders get units" />
        </span>
        {STUDY_KIND_MODES[kind].map((mode) => (
          <label key={mode} className="flex items-center gap-2">
            <input
              type="radio"
              name="way"
              checked={data.draft.mode === mode}
              disabled={save.isPending}
              onChange={() => choose(mode)}
            />
            {WAY_LABELS[kind][mode]}
          </label>
        ))}
      </div>
      {live && data.deployed?.mode !== data.draft.mode && (
        <p className="text-xs text-muted-foreground">Saved; deploy to apply it.</p>
      )}
      {save.isError && <p className="text-xs text-destructive">{save.error.message}</p>}
    </section>
  );
}

/** The distribution with this way: dividing keeps the numbers the draft or the deployed one has. */
function withMode(mode: DistributionMode, data: DistributionResponse): Distribution {
  if (mode === "all") return { mode };
  if (mode === "own") return { mode };
  const divide =
    distributionDivide(data.draft) ?? (data.deployed && distributionDivide(data.deployed)) ?? DEFAULT_DIVIDE;
  return { mode, divide };
}
