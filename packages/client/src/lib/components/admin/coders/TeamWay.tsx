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
import { useDeploymentQuery, useDistributionMutation, useDistributionQuery } from "../../../admin/queries";
import { HelpButton } from "../../../help/HelpButton";
import { useConfirm, type ConfirmOptions } from "../../../hooks/useConfirm";

/** What switching a team's way does (the server keeps each coder only the units they coded), asked before it happens. */
const SWITCH: Partial<Record<DistributionMode, ConfirmOptions>> = {
  divided: {
    title: "Divide units automatically?",
    text: "The units coders were assigned and haven't coded go back: units are divided while coders code. Switching back means assigning them again.",
    confirmLabel: "Divide automatically",
  },
  own: {
    title: "Assign units yourself?",
    text: "Units a coder coded stay theirs. The other units are unassigned until you assign them.",
    confirmLabel: "Assign them myself",
  },
};

/**
 * A team's question at the top of the Coders page: how are units assigned
 * to coders? "I assign them" or "Automatically divide units", saved into
 * the draft after a warning (deploying applies it). `locked`: the page has
 * unsaved changes, which go first.
 */
export function TeamWay({ client, locked }: { client: ResearcherApi; locked: boolean }) {
  const data = useDistributionQuery(client).data;
  const live = !!useDeploymentQuery(client).data;
  const save = useDistributionMutation(client);
  const confirm = useConfirm();
  if (!data) return null;
  const choose = async (mode: DistributionMode) => {
    if (!(await confirm(SWITCH[mode]!))) return;
    save.mutate({ distribution: teamDistribution(mode, data) });
  };
  return (
    <section data-guide="distribution" className="flex flex-col gap-1 text-sm">
      <div
        role="radiogroup"
        aria-label="How are units assigned to coders?"
        className="flex flex-wrap items-center gap-x-4 gap-y-1"
      >
        <span className="flex items-center gap-1.5 font-medium">
          How are units assigned to coders?{" "}
          <HelpButton topic="coders-and-progress" label="Help: how units are assigned" />
        </span>
        {STUDY_KIND_MODES.team.map((mode) => (
          <label key={mode} className="flex items-center gap-2">
            <input
              type="radio"
              name="way"
              checked={data.draft.mode === mode}
              disabled={save.isPending || locked}
              onChange={() => void choose(mode)}
            />
            {WAY_LABELS.team[mode]}
          </label>
        ))}
      </div>
      {locked && <p className="text-xs text-muted-foreground">Save or revert the changes below first.</p>}
      {live && data.deployed?.mode !== data.draft.mode && (
        <p className="text-xs text-muted-foreground">Saved; deploy to apply it.</p>
      )}
      {save.isError && <p className="text-xs text-destructive">{save.error.message}</p>}
    </section>
  );
}

/** A team's distribution with this way: each keeps the numbers the draft or the deployed one has. */
function teamDistribution(mode: DistributionMode, data: DistributionResponse): Distribution {
  const kept = [data.draft, data.deployed].find((d) => d?.mode === mode);
  if (mode === "own") return kept?.mode === "own" ? kept : { mode };
  const divide = (kept && distributionDivide(kept)) ?? DEFAULT_DIVIDE;
  return { mode: "divided", divide };
}
