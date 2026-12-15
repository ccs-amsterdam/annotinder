import { useState } from "react";
import {
  DEFAULT_PARTICIPANT_PARAM,
  isRoleColumn,
  type DistributionMode,
  type ParticipantParam,
  type SetGroupResponse,
  type StudyResponse,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import {
  useDeploymentQuery,
  useDistributionMutation,
  useDistributionQuery,
  useSetGroupsQuery,
  useStudyQuery,
  useUpdateStudyMutation,
} from "../../../admin/queries";
import { distributionWithMode, WAY_LABELS } from "../../../admin/studyKind";
import { canonicalJson } from "../../../design/jsonFormat";
import { HelpButton } from "../../../help/HelpButton";
import { Button } from "@/components/ui/button";
import { GroupSetsPanel, type GroupFilter } from "./GroupSetsPanel";
import { ParticipantParamFields } from "./ParticipantParamFields";
import { Answer, DeployToApply, Question } from "./RadioQuestion";

/** A crowd's group sets: the units' set columns without a role. */
const groupSetsOf = (groups: readonly SetGroupResponse[]) => groups.filter((g) => !isRoleColumn(g.name));

/**
 * A crowd's three questions at the top of the Coders page
 * (docs/client.md §7, "Coders"): whether coders are assigned to unit
 * groups, how units are divided, and how coders take part.
 */
export function CrowdQuestions({
  client,
  filter,
  onFilter,
  onOpenUnits,
}: {
  client: ResearcherApi;
  /** The group whose coders the table shows (null: all). */
  filter: GroupFilter | null;
  onFilter: (filter: GroupFilter | null) => void;
  onOpenUnits: () => void;
}) {
  const groupSets = groupSetsOf(useSetGroupsQuery(client).data ?? []);
  return (
    <div className="flex flex-col gap-4 text-sm">
      <GroupsQuestion
        client={client}
        groupSets={groupSets}
        filter={filter}
        onFilter={onFilter}
        onOpenUnits={onOpenUnits}
      />
      <DivideQuestion client={client} grouped={groupSets.length > 0} />
      <TakePartQuestion client={client} />
    </div>
  );
}

/**
 * 1. Assign coders to unit groups? Yes while the units have group sets
 * (groups imported with the units turn it on); No only once they are gone.
 */
function GroupsQuestion({
  client,
  groupSets,
  filter,
  onFilter,
  onOpenUnits,
}: {
  client: ResearcherApi;
  groupSets: SetGroupResponse[];
  filter: GroupFilter | null;
  onFilter: (filter: GroupFilter | null) => void;
  onOpenUnits: () => void;
}) {
  const [chosen, setChosen] = useState(false);
  const yes = chosen || groupSets.length > 0;
  return (
    <section className="flex flex-col gap-2">
      <Question
        title="Assign coders to unit groups?"
        help={
          <HelpButton label="About unit groups">
            Use this if you expect the unit sets to affect the answers or the coders, and you want to analyse or control
            for it. You can also use the group names in the Questions editor.
          </HelpButton>
        }
      >
        <Answer name="groups" checked={yes} onChoose={() => setChosen(true)}>
          Yes
        </Answer>
        <Answer
          name="groups"
          checked={!yes}
          disabled={groupSets.length > 0}
          title={groupSets.length > 0 ? "Remove the groups first" : undefined}
          onChoose={() => setChosen(false)}
        >
          No
        </Answer>
      </Question>
      {yes && (
        <GroupSetsPanel
          client={client}
          groupSets={groupSets}
          filter={filter}
          onFilter={onFilter}
          onOpenUnits={onOpenUnits}
        />
      )}
    </section>
  );
}

/** How a crowd's way reads with group sets: within the coder's group. */
const IN_GROUP: Record<"all" | "divided", string> = { all: " in their group", divided: " within their group" };

/** 2. How are units divided? Saved into the draft at once (deploying applies it); the numbers are below. */
function DivideQuestion({ client, grouped }: { client: ResearcherApi; grouped: boolean }) {
  const data = useDistributionQuery(client).data;
  const live = !!useDeploymentQuery(client).data;
  const save = useDistributionMutation(client);
  // The way chosen, while it is saved
  const [choosing, setChoosing] = useState<DistributionMode | null>(null);
  if (!data) return null;
  const shown = choosing ?? data.draft.mode;
  const choose = (mode: "all" | "divided") => {
    setChoosing(mode);
    save.mutate({ distribution: distributionWithMode(mode, data) }, { onSettled: () => setChoosing(null) });
  };
  return (
    <section data-guide="distribution" className="flex flex-col gap-1">
      <Question
        title="How are units divided?"
        help={<HelpButton topic="coders-and-progress" label="Help: how units are divided" />}
      >
        {(["all", "divided"] as const).map((mode) => (
          <Answer
            key={mode}
            name="divide"
            checked={shown === mode}
            disabled={save.isPending}
            onChoose={() => choose(mode)}
          >
            {WAY_LABELS.crowd[mode]}
            {grouped && IN_GROUP[mode]}
          </Answer>
        ))}
      </Question>
      <DeployToApply data={data} live={live} />
      {save.isError && <p className="text-xs text-destructive">{save.error.message}</p>}
    </section>
  );
}

/** 3. How do coders take part? Individual links with a participant id, or a single link. */
function TakePartQuestion({ client }: { client: ResearcherApi }) {
  const study = useStudyQuery(client).data;
  if (!study) return null;
  return <TakePartForm key={canonicalJson(study.participantParam)} client={client} study={study} />;
}

function TakePartForm({ client, study }: { client: ResearcherApi; study: StudyResponse }) {
  const update = useUpdateStudyMutation(client);
  const [param, setParam] = useState<ParticipantParam | null>(study.participantParam);
  const dirty = canonicalJson(param) !== canonicalJson(study.participantParam);
  const save = () => update.mutate({ id: study.id, body: { name: study.name, participantParam: param } });
  return (
    <section data-guide="take-part" className="flex flex-col gap-2">
      <Question title="How do coders take part?">
        <Answer
          name="take-part"
          checked={param !== null}
          onChoose={() => setParam(study.participantParam ?? { param: DEFAULT_PARTICIPANT_PARAM })}
        >
          Individual links with a participant id
          <HelpButton label="About individual links">
            Coders can be linked across studies or to a panel company: the id is{" "}
            <span className="font-mono">$session.participant_id</span> (for example in a panel&apos;s return link). A
            link without it doesn&apos;t work. The same link on another device gets the message that this link was used
            on another device: on their own device the coder continues there, or makes a continue link there. A coder
            who lost their device starts over. Someone who didn&apos;t start it contacts you (the contact address in
            Settings).
          </HelpButton>
        </Answer>
        <Answer name="take-part" checked={param === null} onChoose={() => setParam(null)}>
          A single link
          <HelpButton label="About a single link">Anyone with the link can take part.</HelpButton>
        </Answer>
      </Question>
      {param && (
        <div className="pl-6">
          <ParticipantParamFields param={param} onChange={setParam} />
        </div>
      )}
      {update.isError && <p className="text-xs text-destructive">{update.error.message}</p>}
      {dirty && (
        <div>
          <Button size="sm" disabled={update.isPending} onClick={save}>
            Save
          </Button>
        </div>
      )}
    </section>
  );
}
