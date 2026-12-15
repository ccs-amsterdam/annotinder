import { useMemo, useState } from "react";
import { UserPlus } from "lucide-react";
import { type CoderResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { coderColumns, DEFAULT_CODER_SORT, sortCoders, type CoderSort } from "../../../admin/codersTable";
import { kindBrief, signedInCoders } from "../../../admin/studyKind";
import {
  useCoderDeletionMutations,
  useCoderMutations,
  useCodersQuery,
  useCoderSetsUsed,
  useDeletionRequestsQuery,
  useStudyQuery,
} from "../../../admin/queries";
import { HelpButton } from "../../../help/HelpButton";
import { Button } from "@/components/ui/button";
import { TabList } from "@/components/ui/tab-list";
import { AddCodersDialog } from "./AddCodersDialog";
import { BlockCodersDialog } from "./BlockCodersDialog";
import { SelectionBar } from "../../lists/SelectionBar";
import { useSelection } from "../../lists/useSelection";
import { coderActions, selectedActions, type CodersDialog, type OneCoderDialog } from "./CoderActions";
import { codersInText } from "./codersInText";
import { ConfirmDeleteDialog } from "./CoderDeletion";
import { deletionTarget } from "./deletionTarget";
import { DivideCard } from "./DivideCard";
import { coderNames } from "../../../admin/coderNames";
import { CodersTable } from "./CodersTable";
import { EditCoderDialog } from "./EditCoderDialog";
import { HandOverDialog } from "./HandOverDialog";
import { SessionsPanel } from "./SessionsPanel";
import { SetPerCoderForm } from "./SetPerCoderForm";
import { UnassignedNotice } from "./UnassignedNotice";
import { useHandOver } from "./useHandOver";
import { WayChoice } from "./WayChoice";
import { CrowdQuestions } from "./CrowdQuestions";
import type { GroupFilter } from "./GroupSetsPanel";

/** What is open on top of the page. */
type Open =
  | { dialog: "add" }
  | { dialog: OneCoderDialog; coder: CoderResponse }
  | { dialog: CodersDialog; coders: CoderResponse[] }
  | null;

/**
 * The Coders page (docs/client.md §7, "Coders"): once coders are in, how
 * many; a team's way coders get units (`WayChoice`) and who the coders are
 * in a line (the rest is in Settings), or a crowd's three questions
 * (`CrowdQuestions`: groups, how units are divided, how coders take part); with
 * units divided automatically, their numbers and progress (`DivideCard`);
 * with units the researchers assign, the form that makes the sets
 * (`SetPerCoderForm`). Below, the coders with how they came in and their
 * progress, a list as docs/client.md, "Lists", describes. The coder
 * sessions have their own tab, which counts the requests to delete data.
 */
export function CodersPage({
  client,
  onOpenUnits,
  onOpenSettings,
}: {
  client: ResearcherApi;
  onOpenUnits: () => void;
  onOpenSettings: () => void;
}) {
  const requests = useDeletionRequestsQuery(client).data?.length ?? 0;
  const [tab, setTab] = useState<(typeof TABS)[number]>("Coders");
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
        <CodersTab client={client} onOpenUnits={onOpenUnits} onOpenSettings={onOpenSettings} />
      )}
    </div>
  );
}

const TABS = ["Coders", "Sessions"] as const;

/** The Coders tab: who is in, how they get units, who they are, the numbers of divided units, the sets where coders have one, and the coders. */
function CodersTab({
  client,
  onOpenUnits,
  onOpenSettings,
}: {
  client: ResearcherApi;
  onOpenUnits: () => void;
  onOpenSettings: () => void;
}) {
  const ownSets = useCoderSetsUsed(client);
  const crowd = useStudyQuery(client).data?.kind === "crowd";
  const [filter, setFilter] = useState<GroupFilter | null>(null);
  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="flex items-center gap-1.5 text-lg font-medium">
          Coders <HelpButton topic="coders-and-progress" label="Help: coders" />
        </h2>
        <CodersIn client={client} />
        {crowd ? (
          <CrowdQuestions client={client} filter={filter} onFilter={setFilter} onOpenUnits={onOpenUnits} />
        ) : (
          <>
            <WayChoice client={client} />
            <KindLine client={client} onOpenSettings={onOpenSettings} />
          </>
        )}
        <DivideCard client={client} />
        {ownSets && <SetPerCoderForm client={client} onOpenUnits={onOpenUnits} />}
      </section>
      <CodersSection client={client} filter={filter} onClearFilter={() => setFilter(null)} />
    </>
  );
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

/** The study's coders (of one group, with `filter`), with "Add coders" (a team) and their dialogs. */
function CodersSection({
  client,
  filter = null,
  onClearFilter,
}: {
  client: ResearcherApi;
  filter?: GroupFilter | null;
  onClearFilter?: () => void;
}) {
  const team = useStudyQuery(client).data?.kind === "team";
  const codersQuery = useCodersQuery(client);
  const all = codersQuery.data?.coders ?? [];
  const shown = filter ? all.filter((c) => c.groups[filter.set] === filter.group) : all;
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  return (
    <section data-guide="coders-table" className="flex flex-col gap-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-medium">The coders</h3>
        {team && (
          <Button
            data-guide="add-coders"
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => setOpen({ dialog: "add" })}
          >
            <UserPlus className="h-3.5 w-3.5" /> Add coders
          </Button>
        )}
      </header>
      <UnassignedNotice client={client} />
      {filter && (
        <p className="text-sm">
          The coders in group <span className="font-mono">{filter.group}</span> of{" "}
          <span className="font-mono">{filter.set}</span> ({shown.length}) ·{" "}
          <button type="button" onClick={onClearFilter} className="text-primary hover:underline">
            Show all coders
          </button>
        </p>
      )}
      {codersQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading coders…</p>
      ) : all.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {team
            ? "No coders yet. Add coders by email address: they sign in with it."
            : "No coders yet. Coders appear here when they open the study's link."}
        </p>
      ) : (
        <SortedCoders client={client} coders={shown} onOpen={setOpen} />
      )}
      {open?.dialog === "add" && <AddCodersDialog client={client} existing={all} onClose={close} />}
      {open?.dialog === "give" && (
        <HandOverDialog client={client} coder={open.coder} coders={signedInCoders(all)} onClose={close} />
      )}
      {open?.dialog === "edit" && <EditCoderDialog client={client} coder={open.coder} onClose={close} />}
      {open?.dialog === "block" && <BlockCodersDialog client={client} coders={open.coders} onClose={close} />}
      <DeleteCoders client={client} coders={open?.dialog === "delete" ? open.coders : null} onClose={close} />
    </section>
  );
}

/**
 * The coders as a sortable table (docs/client.md, "Lists"): each row's
 * menu, and the selected coders' actions in the bar above it.
 */
function SortedCoders({
  client,
  coders,
  onOpen,
}: {
  client: ResearcherApi;
  coders: CoderResponse[];
  onOpen: (open: Open) => void;
}) {
  const [sort, setSort] = useState<CoderSort>(DEFAULT_CODER_SORT);
  const { counts } = useHandOver(client);
  const { change } = useCoderMutations(client);
  const sorted = useMemo(() => sortCoders(coders, sort), [coders, sort]);
  const ids = useMemo(() => sorted.map((c) => c.coder), [sorted]);
  const selection = useSelection(ids);
  const on = {
    onOne: (dialog: OneCoderDialog, coder: CoderResponse) => onOpen({ dialog, coder }),
    onMany: (dialog: CodersDialog, chosen: CoderResponse[]) => onOpen({ dialog, coders: chosen }),
    onUnblock: (chosen: CoderResponse[]) => change.mutate({ coders: chosen.map((c) => c.coder), blocked: false }),
  };
  const selected = sorted.filter((c) => selection.isSelected(c.coder));
  return (
    <>
      <SelectionBar count={selected.length} actions={selectedActions(selected, on)} onClear={selection.clear} />
      <CodersTable
        coders={sorted}
        columns={coderColumns(coders)}
        sort={sort}
        onSort={setSort}
        selection={selection}
        actions={(coder) => coderActions(coder, counts(coder.coder).units, on)}
      />
      {change.isError && <p className="text-xs text-destructive">{change.error.message}</p>}
    </>
  );
}

/** Deleting coders for good, after confirming. */
function DeleteCoders({
  client,
  coders,
  onClose,
}: {
  client: ResearcherApi;
  coders: CoderResponse[] | null;
  onClose: () => void;
}) {
  const { remove } = useCoderDeletionMutations(client);
  const ids = coders?.map((c) => c.coder) ?? [];
  const select = { coders: ids };
  return (
    <ConfirmDeleteDialog
      target={coders ? deletionTarget(select, ids, coderNames(coders)) : null}
      busy={remove.isPending}
      error={remove.error instanceof Error ? remove.error.message : null}
      onClose={() => {
        remove.reset();
        onClose();
      }}
      onConfirm={(kept) => remove.mutate({ ...select, ...kept }, { onSuccess: onClose })}
    />
  );
}
