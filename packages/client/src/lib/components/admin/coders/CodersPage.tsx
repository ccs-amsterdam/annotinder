import { useState } from "react";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { kindBrief } from "../../../admin/studyKind";
import {
  useCodersQuery,
  useDeletionRequestsQuery,
  useDistributionQuery,
  useStudyKind,
  useStudyQuery,
} from "../../../admin/queries";
import { HelpButton } from "../../../help/HelpButton";
import { TabList } from "@/components/ui/tab-list";
import { AssignPanel } from "./AssignPanel";
import { codersInText } from "./codersInText";
import { CodersSection } from "./CodersSection";
import { DivideCard } from "./DivideCard";
import { SessionsPanel } from "./SessionsPanel";
import { TeamCodersSection } from "./TeamCodersSection";
import { TeamWay } from "./TeamWay";
import { useAssignChanges, type AssignDraft, type UnsavedReport } from "./useAssignDraft";
import { CrowdQuestions } from "./CrowdQuestions";
import type { GroupFilter } from "./GroupSetsPanel";

/**
 * The Coders page (docs/client.md §7, "Coders"): once coders are in, how
 * many; how coders get units (a team: `TeamWay`, the question how units are
 * assigned, and who the coders are in a line, the rest in Settings; a
 * crowd: `CrowdQuestions`, groups, how units are divided and how coders
 * take part); with units divided automatically, their numbers and progress
 * (`DivideCard`); with units a team's researchers assign, the units per
 * number of coders (`AssignPanel`). Below, the coders with how they came in
 * and their progress, a list as docs/client.md, "Lists", describes (a
 * team's with its way's columns, `TeamCodersSection`; a crowd's of one
 * group, as chosen in its groups). The changes to who has which units are
 * a draft until saved (`useAssignChanges`; leaving the page asks,
 * `unsaved`). The coder sessions have their own tab, which counts the
 * requests to delete data.
 */
export function CodersPage({
  client,
  onOpenUnits,
  onOpenSettings,
  unsaved,
}: {
  client: ResearcherApi;
  onOpenUnits: () => void;
  onOpenSettings: () => void;
  unsaved?: UnsavedReport;
}) {
  const requests = useDeletionRequestsQuery(client).data?.length ?? 0;
  const [tab, setTab] = useState<(typeof TABS)[number]>("Coders");
  const draft = useAssignChanges(client, unsaved);
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <TabList
        label="Coders page"
        tabs={TABS}
        tab={tab}
        labels={{
          Sessions: requests > 0 ? `Sessions (${requests} deletion request${requests === 1 ? "" : "s"})` : "Sessions",
        }}
        onChange={setTab}
      />
      {tab === "Sessions" ? (
        <SessionsPanel client={client} />
      ) : (
        <CodersTab client={client} draft={draft} onOpenUnits={onOpenUnits} onOpenSettings={onOpenSettings} />
      )}
    </div>
  );
}

const TABS = ["Coders", "Sessions"] as const;

/** The Coders tab: who is in, how they get units, who they are, the numbers of divided or assigned units, and the coders. */
function CodersTab({
  client,
  draft,
  onOpenUnits,
  onOpenSettings,
}: {
  client: ResearcherApi;
  draft: AssignDraft;
  onOpenUnits: () => void;
  onOpenSettings: () => void;
}) {
  const kind = useStudyKind(client);
  const team = kind === "team";
  const [filter, setFilter] = useState<GroupFilter | null>(null);
  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="flex items-center gap-1.5 text-lg font-medium">
          Coders <HelpButton topic="coders-and-progress" label="Help: coders" />
        </h2>
        <CodersIn client={client} />
        {team ? (
          <>
            <TeamWay client={client} locked={draft.dirty} />
            <KindLine client={client} onOpenSettings={onOpenSettings} />
          </>
        ) : (
          <CrowdQuestions client={client} filter={filter} onFilter={setFilter} onOpenUnits={onOpenUnits} />
        )}
        <DivideCard client={client} />
        {team && <OwnPanel client={client} draft={draft} onOpenUnits={onOpenUnits} />}
      </section>
      {team ? (
        <TeamCodersSection client={client} draft={draft} />
      ) : (
        <CodersSection client={client} filter={filter} onClearFilter={() => setFilter(null)} />
      )}
    </>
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

/** Who the coders are, in a line: "Coders: a team: coders sign in · Settings". */
function KindLine({ client, onOpenSettings }: { client: ResearcherApi; onOpenSettings: () => void }) {
  const study = useStudyQuery(client).data;
  if (!study) return null;
  return (
    <p className="text-sm text-muted-foreground">
      Coders: {kindBrief(study.kind, study.participantParam)} ·{" "}
      <button type="button" onClick={onOpenSettings} className="text-primary hover:underline">
        Change in Settings
      </button>
    </p>
  );
}
