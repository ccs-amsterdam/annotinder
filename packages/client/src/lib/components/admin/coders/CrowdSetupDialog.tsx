import { useState } from "react";
import {
  DEFAULT_PARTICIPANT_PARAM,
  DistributionSchema,
  distributionDivide,
  type Distribution,
  type DistributionResponse,
  type Divide,
  type ParticipantParam,
  type StudyResponse,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { distributionWithMode, WAY_LABELS } from "../../../admin/studyKind";
import { useDistributionMutation } from "../../../admin/queries";
import { HelpButton } from "../../../help/HelpButton";
import { ParticipantParamFields } from "./ParticipantParamFields";
import { Answer, Question } from "./RadioQuestion";
import { DividedNumbers, SetupDialog, SetupQuestion } from "./SetupDialog";
import { useSaveStudy } from "./useSaveStudy";
import { MaxCodersField } from "./JoinFields";

/** How a crowd's way reads with unit groups: within the coder's group. */
const IN_GROUP: Record<"all" | "divided", string> = { all: " in their group", divided: " within their group" };

/** What a crowd's setup answers. */
interface CrowdAnswers {
  groups: boolean | null;
  mode: "all" | "divided" | null;
  divide: Divide;
  /** Individual links with a participant id, or a single link. */
  individual: boolean | null;
  param: ParticipantParam;
  maxCoders: number | null;
}

/**
 * A crowd's setup (docs/client.md §7, "Coders"): whether coders are
 * assigned to unit groups (No only without group sets), how units are
 * divided, how coders take part, and the most coders. The participant id
 * and the most coders are saved at once,
 * the distribution into the draft (deploying applies it); unit groups are
 * made on the page (`onGroups`: the answer).
 */
export function CrowdSetupDialog({
  client,
  study,
  data,
  groups,
  hasGroupSets,
  onGroups,
  onClose,
}: {
  client: ResearcherApi;
  study: StudyResponse;
  data: DistributionResponse;
  /** Coders are assigned to unit groups (as set up). */
  groups: boolean;
  hasGroupSets: boolean;
  onGroups: (groups: boolean) => void;
  onClose: () => void;
}) {
  const saveDistribution = useDistributionMutation(client);
  const saveStudy = useSaveStudy(client, study);
  const [answers, setAnswers] = useState<CrowdAnswers>(() => startAnswers(data, study, groups));
  const set = (patch: Partial<CrowdAnswers>) => setAnswers((a) => ({ ...a, ...patch }));
  const distribution = crowdDistribution(answers);
  const participantParam = answers.individual ? answers.param : null;
  const ready = distribution !== null && answers.groups !== null && answers.individual !== null;
  const save = async () => {
    await saveStudy({ participantParam, maxCoders: answers.maxCoders });
    await saveDistribution.mutateAsync({ distribution: distribution! });
    onGroups(answers.groups!);
  };
  return (
    <SetupDialog ready={ready} onSave={save} onClose={onClose}>
      <GroupsQuestion value={answers.groups} locked={hasGroupSets} onChange={(groups) => set({ groups })} />
      <DivideQuestion client={client} answers={answers} onChange={set} />
      <TakePartQuestion answers={answers} onChange={set} />
      <MaxCodersField crowd value={answers.maxCoders} onChange={(maxCoders) => set({ maxCoders })} />
    </SetupDialog>
  );
}

/** The answers to start with: as set up, or none. */
function startAnswers(data: DistributionResponse, study: StudyResponse, groups: boolean): CrowdAnswers {
  const divide = distributionDivide(distributionWithMode("divided", data))!;
  const param = study.participantParam ?? { param: DEFAULT_PARTICIPANT_PARAM };
  const { maxCoders } = study;
  if (!data.setUp) return { groups: null, mode: null, divide, individual: null, param, maxCoders };
  const mode = data.draft.mode === "divided" ? "divided" : "all";
  return { groups, mode, divide, individual: study.participantParam !== null, param, maxCoders };
}

/** The distribution the answers make; null until they are complete and valid. */
function crowdDistribution({ mode, divide }: CrowdAnswers): Distribution | null {
  if (mode === "all") return { mode };
  if (mode === "divided") return DistributionSchema.safeParse({ mode, divide }).data ?? null;
  return null;
}

/** 1. Assign coders to unit groups? No only while there are no group sets. */
function GroupsQuestion({
  value,
  locked,
  onChange,
}: {
  value: boolean | null;
  locked: boolean;
  onChange: (groups: boolean) => void;
}) {
  return (
    <SetupQuestion>
      <Question
        title="Assign coders to unit groups?"
        help={
          <HelpButton label="About unit groups">
            Use this if you expect the unit sets to affect the answers or the coders, and you want to analyse or control
            for it. You can also use the group names in the Questions editor.
          </HelpButton>
        }
      >
        <Answer name="groups" checked={value === true} onChoose={() => onChange(true)}>
          Yes
        </Answer>
        <Answer
          name="groups"
          checked={value === false}
          disabled={locked}
          title={locked ? "Delete the groups first" : undefined}
          onChoose={() => onChange(false)}
        >
          No
        </Answer>
      </Question>
      {locked && <p className="text-xs text-muted-foreground">No: delete the group sets on the Coders page first.</p>}
    </SetupQuestion>
  );
}

/** 2. How are units divided? With divided units, their numbers. */
function DivideQuestion({
  client,
  answers,
  onChange,
}: {
  client: ResearcherApi;
  answers: CrowdAnswers;
  onChange: (patch: Partial<CrowdAnswers>) => void;
}) {
  const more =
    answers.mode === "divided" ? (
      <DividedNumbers client={client} divide={answers.divide} onChange={(divide) => onChange({ divide })} />
    ) : null;
  return (
    <SetupQuestion more={more}>
      <Question
        title="How are units divided?"
        help={<HelpButton topic="coders-and-progress" label="Help: how units are divided" />}
      >
        {(["all", "divided"] as const).map((mode) => (
          <Answer key={mode} name="divide" checked={answers.mode === mode} onChoose={() => onChange({ mode })}>
            {WAY_LABELS.crowd[mode]}
            {answers.groups && IN_GROUP[mode]}
          </Answer>
        ))}
      </Question>
    </SetupQuestion>
  );
}

/** 3. How do coders take part? Individual links with a participant id, or a single link. */
function TakePartQuestion({
  answers,
  onChange,
}: {
  answers: CrowdAnswers;
  onChange: (patch: Partial<CrowdAnswers>) => void;
}) {
  const more = answers.individual ? (
    <ParticipantParamFields param={answers.param} onChange={(param) => onChange({ param })} />
  ) : null;
  return (
    <SetupQuestion more={more}>
      <Question title="How do coders take part?">
        <Answer name="take-part" checked={answers.individual === true} onChoose={() => onChange({ individual: true })}>
          Individual links with a participant id
          <HelpButton label="About individual links">
            Coders can be linked across studies or to a panel company: the id is{" "}
            <span className="font-mono">$session.participant_id</span> (for example in a panel&apos;s return link). A
            link without it doesn&apos;t work. The same link on another device gets the message that this link was used
            on another device: on their own device the coder continues there, or makes a continue link there. A coder
            who lost their device starts over. Someone who didn&apos;t start it contacts you (the contact person in
            Settings).
          </HelpButton>
        </Answer>
        <Answer
          name="take-part"
          checked={answers.individual === false}
          onChoose={() => onChange({ individual: false })}
        >
          A single link
          <HelpButton label="About a single link">Anyone with the link can take part.</HelpButton>
        </Answer>
      </Question>
    </SetupQuestion>
  );
}
