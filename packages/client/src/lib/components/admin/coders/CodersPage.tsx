import { useState } from "react";
import { UserPlus } from "lucide-react";
import { type CoderKind, type CoderResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { DEFAULT_CODER_SORT, codersOfKind, sortCoders, type CoderSort } from "../../../admin/codersTable";
import {
  useCoderDeletionMutations,
  useCodersQuery,
  useDeletionRequestsQuery,
  useDistributionQuery,
  useWhoCodes,
} from "../../../admin/queries";
import { HelpButton } from "../../../help/HelpButton";
import { Button } from "@/components/ui/button";
import { TabList } from "@/components/ui/tab-list";
import { AddCodersDialog } from "./AddCodersDialog";
import { CoderActions } from "./CoderActions";
import { ConfirmDeleteDialog } from "./CoderDeletion";
import { deletionTarget } from "./deletionTarget";
import { DistributionSection } from "./DistributionSection";
import { coderNames } from "../../../admin/coderNames";
import { CodersTable } from "./CodersTable";
import { EditCoderDialog } from "./EditCoderDialog";
import { HandOverDialog } from "./HandOverDialog";
import { SessionsPanel } from "./SessionsPanel";
import { SetPerCoderForm } from "./SetPerCoderForm";
import { SignupSettings } from "./SignupSettings";
import { UnassignedNotice } from "./UnassignedNotice";
import { useHandOver } from "./useHandOver";
import { WhoCodesSettings } from "./WhoCodesSettings";

/** What is open on top of the page. */
type Open = { dialog: "add" } | { dialog: "edit" | "delete" | "give"; coder: CoderResponse } | null;

/**
 * The Coders page (docs/client.md §7, "Coders"): who codes
 * (`WhoCodesSettings`), which units they get (`DistributionSection`), then
 * by unit distribution: with a set per coder the form that makes the sets
 * (`SetPerCoderForm`), otherwise adding expert coders and letting them
 * register (`SignupSettings`). Below, the coders with their units and
 * progress. The coder sessions have their own tab, which counts the
 * requests to delete data.
 */
export function CodersPage({ client, onOpenUnits }: { client: ResearcherApi; onOpenUnits: () => void }) {
  const who = useWhoCodes(client);
  const kind = who?.kind;
  const ownSets = useDistributionQuery(client).data?.draft.mode === "own";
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
        <CodersTab client={client} kind={kind} ownSets={ownSets} onOpenUnits={onOpenUnits} />
      )}
    </div>
  );
}

const TABS = ["Coders", "Sessions"] as const;

/** The Coders tab: who codes, the distribution, the way coders get units, and the coders. */
function CodersTab({
  client,
  kind,
  ownSets,
  onOpenUnits,
}: {
  client: ResearcherApi;
  kind: CoderKind | null | undefined;
  ownSets: boolean;
  onOpenUnits: () => void;
}) {
  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="flex items-center gap-1.5 text-lg font-medium">
          Coders <HelpButton topic="coders-and-progress" label="Help: coders" />
        </h2>
        <WhoCodesSettings client={client} />
        {kind && <DistributionSection client={client} kind={kind} />}
        {kind === "expert" && ownSets && <SetPerCoderForm client={client} onOpenUnits={onOpenUnits} />}
        {kind === "expert" && !ownSets && <SignupSettings client={client} />}
      </section>
      <CodersSection client={client} kind={kind} addable={kind === "expert" && !ownSets} />
    </>
  );
}

/** The study's coders of the chosen kind, with their dialogs; `addable`: with "Add coders". */
function CodersSection({
  client,
  kind,
  addable,
}: {
  client: ResearcherApi;
  kind: CoderKind | null | undefined;
  addable: boolean;
}) {
  const codersQuery = useCodersQuery(client);
  const all = codersQuery.data?.coders ?? [];
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  return (
    <section data-guide="coders-table" className="flex flex-col gap-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-medium">The coders</h3>
        {addable && (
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
      {kind === null ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          Who codes isn&apos;t chosen yet: choose expert coders or a crowd above. The coders appear here.
        </p>
      ) : kind && !codersQuery.isLoading ? (
        <KindCoders
          client={client}
          kind={kind}
          coders={codersOfKind(all, kind)}
          onEdit={(coder) => setOpen({ dialog: "edit", coder })}
          onDelete={(coder) => setOpen({ dialog: "delete", coder })}
          onHandOver={(coder) => setOpen({ dialog: "give", coder })}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Loading coders…</p>
      )}
      {open?.dialog === "add" && <AddCodersDialog client={client} existing={all} onClose={close} />}
      {open?.dialog === "give" && (
        <HandOverDialog client={client} coder={open.coder} coders={codersOfKind(all, "expert")} onClose={close} />
      )}
      {open?.dialog === "edit" && <EditCoderDialog client={client} coder={open.coder} onClose={close} />}
      <DeleteCoder client={client} coder={open?.dialog === "delete" ? open.coder : null} onClose={close} />
    </section>
  );
}

const NO_CODERS: Record<CoderKind, string> = {
  expert: "No expert coders yet: add them above.",
  crowd: "No coders yet. A crowd's coders appear here when they start, one for each participant id from the link.",
};

/** The coders of one kind as a sortable table, with each row's actions. */
function KindCoders({
  client,
  kind,
  coders,
  onEdit,
  onDelete,
  onHandOver,
}: {
  client: ResearcherApi;
  kind: CoderKind;
  coders: CoderResponse[];
  onEdit: (coder: CoderResponse) => void;
  onDelete: (coder: CoderResponse) => void;
  onHandOver: (coder: CoderResponse) => void;
}) {
  const [sort, setSort] = useState<CoderSort>(DEFAULT_CODER_SORT);
  const { counts } = useHandOver(client);
  if (coders.length === 0)
    return (
      <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{NO_CODERS[kind]}</p>
    );
  return (
    <>
      <CodersTable
        kind={kind}
        coders={sortCoders(coders, sort)}
        sort={sort}
        onSort={setSort}
        actions={(coder) => (
          <CoderActions
            coder={coder}
            units={counts(coder.coder).units}
            onEdit={() => onEdit(coder)}
            onHandOver={() => onHandOver(coder)}
            onDelete={() => onDelete(coder)}
          />
        )}
      />
    </>
  );
}

/** Deleting a coder for good, after confirming. */
function DeleteCoder({
  client,
  coder,
  onClose,
}: {
  client: ResearcherApi;
  coder: CoderResponse | null;
  onClose: () => void;
}) {
  const { remove } = useCoderDeletionMutations(client);
  const select = coder ? { coders: [coder.coder] } : null;
  return (
    <ConfirmDeleteDialog
      target={coder && select ? deletionTarget(select, [coder.coder], coderNames([coder])) : null}
      busy={remove.isPending}
      error={remove.error instanceof Error ? remove.error.message : null}
      onClose={() => {
        remove.reset();
        onClose();
      }}
      onConfirm={(kept) => select && remove.mutate({ ...select, ...kept }, { onSuccess: onClose })}
    />
  );
}
