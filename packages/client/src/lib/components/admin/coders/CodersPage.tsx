import { useState } from "react";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { kindBrief } from "../../../admin/studyKind";
import {
  useCodersQuery,
  useDeletionRequestsQuery,
  useDistributionQuery,
  useSetGroupsQuery,
  useStudyKind,
  useStudyQuery,
} from "../../../admin/queries";
import { groupSetsOf } from "../../../admin/setKinds";
import { HelpButton } from "../../../help/HelpButton";
import { AssignPanel } from "./AssignPanel";
import { codersInText } from "./codersInText";
import { CodersSection } from "./CodersSection";
import { DivideCard } from "./DivideCard";
import { CODERS_DATA_ID, CodersData } from "./CodersData";
import { TeamCodersSection } from "./TeamCodersSection";
import { useAssignChanges, type AssignDraft, type UnsavedReport } from "./useAssignDraft";
import { CodersSetup } from "./CodersSetup";
import { GroupSetsPanel, type GroupFilter } from "./GroupSetsPanel";
import { StudyLink } from "./StudyLink";

/**
 * The Coders page (docs/client.md §7, "Coders"): the link coders join by
 * (`StudyLink`, with its menu and, for a crowd, its links per value and the recruiter page); once coders are in, how many; the setup, chosen once in a dialog and shown as a summary
 * (`CodersSetup`: who can join a team, the most coders, a team's way of
 * assigning units, a crowd's unit groups, way of dividing units and how
 * coders take part); a team's coders in a line, the contact person in
 * Settings; a crowd's group sets (`GroupSetsPanel`);
 * with units divided automatically, their progress (`DivideCard`); with
 * units a team's researchers assign, the units per number of coders
 * (`AssignPanel`). Below, the coders with how they came in,
 * their progress and their last session, a list as docs/client.md, "Lists",
 * describes (a team's with its way's columns, `TeamCodersSection`; a
 * crowd's of one group, as chosen in its groups); a coder's sessions are in
 * their row's menu. The changes to who has which units are a draft until
 * saved (`useAssignChanges`; leaving the page asks, `unsaved`). Last, the
 * coders' data (`CodersData`), which a notice at the top points to while
 * coders ask to delete their answers.
 */
export function CodersPage({
  client,
  onOpenUnits,
  onOpenSettings,
  onOpenDeploy,
  unsaved,
}: {
  client: ResearcherApi;
  onOpenUnits: () => void;
  onOpenSettings: () => void;
  onOpenDeploy: () => void;
  unsaved?: UnsavedReport;
}) {
  const draft = useAssignChanges(client, unsaved);
  const kind = useStudyKind(client);
  const team = kind === "team";
  const [filter, setFilter] = useState<GroupFilter | null>(null);
  const groupSets = groupSetsOf(useSetGroupsQuery(client).data ?? []);
  // A crowd answered Yes to unit groups before making any (with group sets it is Yes)
  const [groupsChosen, setGroupsChosen] = useState(false);
  const showGroups = !team && (groupSets.length > 0 || groupsChosen);
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <DeletionNotice client={client} />
      <section className="flex flex-col gap-3">
        <h2 className="flex items-center gap-1.5 text-lg font-medium">
          Coders <HelpButton topic="coders-and-progress" label="Help: coders" />
        </h2>
        <StudyLink client={client} onOpenDeploy={onOpenDeploy} />
        <CodersIn client={client} />
        {kind && (
          <CodersSetup
            client={client}
            kind={kind}
            locked={team && draft.dirty}
            groupSets={groupSets}
            groupsChosen={groupsChosen}
            onGroupsChosen={setGroupsChosen}
          />
        )}
        {team && <KindLine client={client} onOpenSettings={onOpenSettings} />}
        {showGroups && (
          <section data-guide="unit-groups" aria-label="Unit groups" className="flex flex-col gap-2 text-sm">
            <h3 className="font-medium">Unit groups</h3>
            <GroupSetsPanel
              client={client}
              groupSets={groupSets}
              filter={filter}
              onFilter={setFilter}
              onOpenUnits={onOpenUnits}
            />
          </section>
        )}
        <DivideCard client={client} />
        {team && <OwnPanel client={client} draft={draft} onOpenUnits={onOpenUnits} />}
      </section>
      {team ? (
        <TeamCodersSection client={client} draft={draft} />
      ) : (
        <CodersSection client={client} filter={filter} onClearFilter={() => setFilter(null)} />
      )}
      <CodersData client={client} />
    </div>
  );
}

/** While coders ask to delete their answers (not those to delete later): how many, and a link to the coders' data. */
function DeletionNotice({ client }: { client: ResearcherApi }) {
  const requests = (useDeletionRequestsQuery(client).data ?? []).filter(
    (s) => s.deletionRequest && !s.deletionRequest.postponedAt,
  ).length;
  if (requests === 0) return null;
  return (
    <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">
      {requests === 1 ? "A coder asks" : `${requests} coders ask`} to delete their answers ·{" "}
      <a href={`#${CODERS_DATA_ID}`} className="text-primary hover:underline">
        See the coders&apos; data
      </a>
    </p>
  );
}

/** With units the researchers assign: the panel at the top. */
function OwnPanel({
  client,
  draft,
  onOpenUnits,
}: {
  client: ResearcherApi;
  draft: AssignDraft;
  onOpenUnits: () => void;
}) {
  const own = useDistributionQuery(client).data?.draft.mode === "own";
  return own && <AssignPanel client={client} draft={draft} onOpenUnits={onOpenUnits} />;
}

/** Once coders are in, how many, and how many can still continue (`codersInText`). */
function CodersIn({ client }: { client: ResearcherApi }) {
  const text = codersInText(useCodersQuery(client).data?.coders ?? []);
  return text && <p className="text-sm">{text}</p>;
}

/** Who the coders are, in a line, with the way to the contact person in Settings. */
function KindLine({ client, onOpenSettings }: { client: ResearcherApi; onOpenSettings: () => void }) {
  const study = useStudyQuery(client).data;
  if (!study) return null;
  return (
    <p className="text-sm text-muted-foreground">
      Coders: {kindBrief(study.kind, study.participantParam)} ·{" "}
      <button type="button" onClick={onOpenSettings} className="text-primary hover:underline">
        Contact person in Settings
      </button>
    </p>
  );
}
