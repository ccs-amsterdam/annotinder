import { useState } from "react";
import {
  ownCodersPerUnit,
  type DistributionResponse,
  type SetGroupResponse,
  type StudyKind,
  type StudyResponse,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useDeploymentQuery, useDistributionQuery, useStudyQuery } from "../../../admin/queries";
import { canonicalJson } from "../../../design/jsonFormat";
import { Button } from "@/components/ui/button";
import { CrowdSetupDialog } from "./CrowdSetupDialog";
import { TeamSetupDialog } from "./TeamSetupDialog";
import { joinText, maxCodersText, takePartText, wayText } from "./setupText";

/** Before the first setup: what it is for. */
const NOT_SET_UP: Record<StudyKind, string> = {
  team: "Choose who can join and how units are assigned to coders.",
  crowd: "Choose how coders get units and how they take part.",
};

/**
 * The Coders page's setup (docs/client.md §7, "Coders"): what is chosen
 * once and rarely changed, in a dialog, saved as a draft that deploying
 * applies (all of it: who can join, how units are assigned, how a crowd
 * takes part, the most coders). Before the first setup only a line
 * and Set up; then a summary with Change setup. `locked`: the page has
 * unsaved changes, which go first. A crowd's unit groups: as set up
 * (`groupsChosen`), or there are group sets.
 */
export function CodersSetup({
  client,
  kind,
  locked,
  groupSets,
  groupsChosen,
  onGroupsChosen,
}: {
  client: ResearcherApi;
  kind: StudyKind;
  locked: boolean;
  groupSets: SetGroupResponse[];
  groupsChosen: boolean;
  onGroupsChosen: (groups: boolean) => void;
}) {
  const data = useDistributionQuery(client).data;
  const study = useStudyQuery(client).data;
  const [open, setOpen] = useState(false);
  if (!data || !study) return null;
  const groups = groupSets.length > 0 || groupsChosen;
  return (
    <section data-guide="distribution" aria-label="Setup" className="flex flex-col items-start gap-2 text-sm">
      {data.setUp ? (
        <SetupSummary study={study} data={data} groups={groups} groupSets={groupSets} />
      ) : (
        <p className="text-muted-foreground">{NOT_SET_UP[kind]}</p>
      )}
      <Button size="sm" variant={data.setUp ? "outline" : "default"} disabled={locked} onClick={() => setOpen(true)}>
        {data.setUp ? "Change setup" : "Set up"}
      </Button>
      {locked && <p className="text-xs text-muted-foreground">Save or revert the changes below first.</p>}
      <DeployToApply client={client} study={study} data={data} />
      {open &&
        (kind === "team" ? (
          <TeamSetupDialog client={client} study={study} data={data} onClose={() => setOpen(false)} />
        ) : (
          <CrowdSetupDialog
            client={client}
            study={study}
            data={data}
            groups={groups}
            hasGroupSets={groupSets.length > 0}
            onGroups={onGroupsChosen}
            onClose={() => setOpen(false)}
          />
        ))}
    </section>
  );
}

/** The setup in a few lines: who can join, the most coders, a crowd's unit groups, how units are given out, and a crowd's links. */
function SetupSummary({
  study,
  data,
  groups,
  groupSets,
}: {
  study: StudyResponse;
  data: DistributionResponse;
  groups: boolean;
  groupSets: SetGroupResponse[];
}) {
  const crowd = study.kind === "crowd";
  const sets = groupSets.map((g) => g.name).join(", ");
  return (
    <dl data-guide="divide-numbers" className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
      {!crowd && <Line term="Joining">{joinText(study.selfSignUp)}</Line>}
      {crowd && <Line term="Unit groups">{!groups ? "no" : sets || "yes, none made yet"}</Line>}
      <Line term="Units">{wayText(data.draft, crowd && groups)}</Line>
      {data.draft.mode === "own" && <Line term="Max coders per unit">{String(ownCodersPerUnit(data.draft))}</Line>}
      {crowd && <Line term="Taking part">{takePartText(study.participantParam)}</Line>}
      <Line term="Most coders">{maxCodersText(study.maxCoders)}</Line>
    </dl>
  );
}

function Line({ term, children }: { term: string; children: string }) {
  return (
    <>
      <dt className="text-muted-foreground">{term}</dt>
      <dd>{children}</dd>
    </>
  );
}

/**
 * "Saved as a draft; deploy to apply it." while the deployed study's Coders
 * setup is another: how units are given out, who can join, the participant
 * id, the most coders. All of it waits for a deploy.
 */
function DeployToApply({
  client,
  study,
  data,
}: {
  client: ResearcherApi;
  study: StudyResponse;
  data: DistributionResponse;
}) {
  const deployment = useDeploymentQuery(client).data;
  if (!deployment) return null;
  const draft = {
    distribution: data.draft,
    maxCoders: study.maxCoders,
    participantParam: study.participantParam,
    selfSignUp: study.selfSignUp,
  };
  const live = { distribution: data.deployed, ...deployment.setup };
  if (canonicalJson(draft) === canonicalJson(live)) return null;
  return (
    <p className="rounded-md bg-amber-500/10 px-2 py-1 text-xs text-amber-800 dark:text-amber-300">
      Saved as a draft: coders get it when you deploy.
    </p>
  );
}
