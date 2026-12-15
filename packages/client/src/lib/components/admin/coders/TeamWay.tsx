import { useState } from "react";
import { STUDY_KIND_MODES, type DistributionMode } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { distributionWithMode, WAY_LABELS } from "../../../admin/studyKind";
import { useDeploymentQuery, useDistributionMutation, useDistributionQuery } from "../../../admin/queries";
import { HelpButton } from "../../../help/HelpButton";
import { useConfirm, type ConfirmOptions } from "../../../hooks/useConfirm";
import { Answer, DeployToApply, Question } from "./RadioQuestion";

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
  // The way chosen, while it is saved
  const [choosing, setChoosing] = useState<DistributionMode | null>(null);
  if (!data) return null;
  const shown = choosing ?? data.draft.mode;
  const choose = async (mode: DistributionMode) => {
    if (!(await confirm(SWITCH[mode]!))) return;
    setChoosing(mode);
    save.mutate({ distribution: distributionWithMode(mode, data) }, { onSettled: () => setChoosing(null) });
  };
  return (
    <section data-guide="distribution" className="flex flex-col gap-1 text-sm">
      <Question
        title="How are units assigned to coders?"
        help={<HelpButton topic="coders-and-progress" label="Help: how units are assigned" />}
      >
        {STUDY_KIND_MODES.team.map((mode) => (
          <Answer
            key={mode}
            name="way"
            checked={shown === mode}
            disabled={save.isPending || locked}
            onChoose={() => void choose(mode)}
          >
            {WAY_LABELS.team[mode]}
          </Answer>
        ))}
      </Question>
      {locked && <p className="text-xs text-muted-foreground">Save or revert the changes below first.</p>}
      <DeployToApply data={data} live={live} />
      {save.isError && <p className="text-xs text-destructive">{save.error.message}</p>}
    </section>
  );
}
