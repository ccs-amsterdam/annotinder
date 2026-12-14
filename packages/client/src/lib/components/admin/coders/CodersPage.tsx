import { useMemo, useState } from "react";
import { UserPlus } from "lucide-react";
import { type CoderResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { coderColumns, DEFAULT_CODER_SORT, sortCoders, type CoderSort } from "../../../admin/codersTable";
import { joinBrief, signedInCoders } from "../../../admin/join";
import {
  useCoderDeletionMutations,
  useCoderMutations,
  useCodersQuery,
  useCoderSetsUsed,
  useCurrentDistribution,
  useDeletionRequestsQuery,
  useDistributionQuery,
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
import { CoderUnitsDialog } from "./CoderUnitsDialog";
import { deletionTarget } from "./deletionTarget";
import { distributionLabel } from "./distributionText";
import { DivideCard } from "./DivideCard";
import { coderNames } from "../../../admin/coderNames";
import { CodersTable } from "./CodersTable";
import { EditCoderDialog } from "./EditCoderDialog";
import { HandOverDialog } from "./HandOverDialog";
import { SessionsPanel } from "./SessionsPanel";
import { SetPerCoderForm } from "./SetPerCoderForm";
import { UnassignedNotice } from "./UnassignedNotice";
import { useHandOver } from "./useHandOver";

/** What is open on top of the page. */
type Open =
  | { dialog: "add" }
  | { dialog: OneCoderDialog; coder: CoderResponse }
  | { dialog: CodersDialog; coders: CoderResponse[] }
  | null;

/**
 * The Coders page (docs/client.md §7, "Coders"): once coders are in, how
 * many; how coders join and get units in one line (the settings are in
 * Settings); with units that still need coders, their numbers and progress
 * (`DivideCard`); with sets per coder, the form that makes the sets
 * (`SetPerCoderForm`). Below, the coders with how they joined and their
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

/** The Coders tab: who is in, the two settings in a line, the numbers of divided units, the sets where coders have one, and the coders. */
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
  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="flex items-center gap-1.5 text-lg font-medium">
          Coders <HelpButton topic="coders-and-progress" label="Help: coders" />
        </h2>
        <CodersIn client={client} />
        <CoderSettingsLine client={client} onOpenSettings={onOpenSettings} />
        <DivideCard client={client} />
        {ownSets && <SetPerCoderForm client={client} onOpenUnits={onOpenUnits} />}
      </section>
      <CodersSection client={client} />
    </>
  );
}

/** Once coders are in, how many, and how many can still continue (`codersInText`). */
function CodersIn({ client }: { client: ResearcherApi }) {
  const text = codersInText(useCodersQuery(client).data?.coders ?? []);
  return text && <p className="text-sm">{text}</p>;
}

/** How coders join and get units, in a line: "Coders sign in · All units · Change in Settings". */
function CoderSettingsLine({ client, onOpenSettings }: { client: ResearcherApi; onOpenSettings: () => void }) {
  const join = useStudyQuery(client).data?.join;
  const distribution = useDistributionQuery(client).data?.draft;
  if (join === undefined || !distribution) return null;
  const joins = join ? joinBrief(join) : "how coders join is not chosen yet";
  return (
    <p className="text-sm">
      {joins[0].toUpperCase() + joins.slice(1)} · {distributionLabel(distribution)} ·{" "}
      <button type="button" onClick={onOpenSettings} className="text-primary hover:underline">
        Change in Settings
      </button>
    </p>
  );
}

/** The study's coders, with "Add coders" and their dialogs. */
function CodersSection({ client }: { client: ResearcherApi }) {
  const codersQuery = useCodersQuery(client);
  const all = codersQuery.data?.coders ?? [];
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  return (
    <section data-guide="coders-table" className="flex flex-col gap-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-medium">The coders</h3>
        <Button
          data-guide="add-coders"
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={() => setOpen({ dialog: "add" })}
        >
          <UserPlus className="h-3.5 w-3.5" /> Add coders
        </Button>
      </header>
      <UnassignedNotice client={client} />
      {codersQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading coders…</p>
      ) : all.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          No coders yet. Add coders by email address; coders who sign up or join by the link appear here when they
          start.
        </p>
      ) : (
        <SortedCoders client={client} coders={all} onOpen={setOpen} />
      )}
      {open?.dialog === "add" && <AddCodersDialog client={client} existing={all} onClose={close} />}
      {open?.dialog === "give" && (
        <HandOverDialog client={client} coder={open.coder} coders={signedInCoders(all)} onClose={close} />
      )}
      {open?.dialog === "edit" && <EditCoderDialog client={client} coder={open.coder} onClose={close} />}
      {open?.dialog === "units" && <CoderUnitsDialog client={client} coders={open.coders} onClose={close} />}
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
  const mixed = useCurrentDistribution(client)?.mode === "mixed";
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
      <SelectionBar count={selected.length} actions={selectedActions(selected, mixed, on)} onClear={selection.clear} />
      <CodersTable
        coders={sorted}
        columns={coderColumns(coders, mixed)}
        sort={sort}
        onSort={setSort}
        selection={selection}
        actions={(coder) => coderActions(coder, counts(coder.coder).units, mixed, on)}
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
