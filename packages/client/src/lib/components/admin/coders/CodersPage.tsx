import { useState } from "react";
import { UserPlus } from "lucide-react";
import { type CoderResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { DEFAULT_CODER_SORT, sortCoders, type CoderSort } from "../../../admin/codersTable";
import { signedInCoders } from "../../../admin/join";
import {
  useCoderDeletionMutations,
  useCoderMutations,
  useCodersQuery,
  useDeletionRequestsQuery,
  useDistributionQuery,
} from "../../../admin/queries";
import { HelpButton } from "../../../help/HelpButton";
import { Button } from "@/components/ui/button";
import { TabList } from "@/components/ui/tab-list";
import { AddCodersDialog } from "./AddCodersDialog";
import { BlockCodersDialog } from "./BlockCodersDialog";
import { CoderActions } from "./CoderActions";
import { ConfirmDeleteDialog } from "./CoderDeletion";
import { CoderUnitsDialog } from "./CoderUnitsDialog";
import { deletionTarget } from "./deletionTarget";
import { DistributionSection } from "./DistributionSection";
import { coderNames } from "../../../admin/coderNames";
import { CodersTable } from "./CodersTable";
import { EditCoderDialog } from "./EditCoderDialog";
import { HandOverDialog } from "./HandOverDialog";
import { JoinSection } from "./JoinSection";
import { SessionsPanel } from "./SessionsPanel";
import { SetPerCoderForm } from "./SetPerCoderForm";
import { UnassignedNotice } from "./UnassignedNotice";
import { useHandOver } from "./useHandOver";

/** What is open on top of the page. */
type Open = { dialog: "add" } | { dialog: "edit" | "delete" | "give" | "units" | "block"; coder: CoderResponse } | null;

/**
 * The Coders page (docs/client.md §7, "Coders"): how coders join
 * (`JoinSection`) and which units they get (`DistributionSection`), two
 * settings for coders who join from now on; with a set per coder, the form
 * that makes the sets (`SetPerCoderForm`). Below, the coders with how they
 * joined, how they get units and their progress. The coder sessions have
 * their own tab, which counts the requests to delete data.
 */
export function CodersPage({ client, onOpenUnits }: { client: ResearcherApi; onOpenUnits: () => void }) {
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
      {tab === "Sessions" ? <SessionsPanel client={client} /> : <CodersTab client={client} onOpenUnits={onOpenUnits} />}
    </div>
  );
}

const TABS = ["Coders", "Sessions"] as const;

/** The Coders tab: the two settings, the sets where each coder has one, and the coders. */
function CodersTab({ client, onOpenUnits }: { client: ResearcherApi; onOpenUnits: () => void }) {
  const ownSets = useDistributionQuery(client).data?.draft.mode === "own";
  return (
    <>
      <section className="flex flex-col gap-3">
        <h2 className="flex items-center gap-1.5 text-lg font-medium">
          Coders <HelpButton topic="coders-and-progress" label="Help: coders" />
        </h2>
        <JoinSection client={client} />
        <DistributionSection client={client} />
        {ownSets && <SetPerCoderForm client={client} onOpenUnits={onOpenUnits} />}
      </section>
      <CodersSection client={client} />
    </>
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
        <SortedCoders client={client} coders={all} onOpen={(dialog, coder) => setOpen({ dialog, coder })} />
      )}
      {open?.dialog === "add" && <AddCodersDialog client={client} existing={all} onClose={close} />}
      {open?.dialog === "give" && (
        <HandOverDialog client={client} coder={open.coder} coders={signedInCoders(all)} onClose={close} />
      )}
      {open?.dialog === "edit" && <EditCoderDialog client={client} coder={open.coder} onClose={close} />}
      {open?.dialog === "units" && <CoderUnitsDialog client={client} coder={open.coder} onClose={close} />}
      {open?.dialog === "block" && <BlockCodersDialog client={client} coders={[open.coder]} onClose={close} />}
      <DeleteCoder client={client} coder={open?.dialog === "delete" ? open.coder : null} onClose={close} />
    </section>
  );
}

/** The coders as a sortable table, with each row's actions. */
function SortedCoders({
  client,
  coders,
  onOpen,
}: {
  client: ResearcherApi;
  coders: CoderResponse[];
  onOpen: (dialog: "edit" | "delete" | "give" | "units" | "block", coder: CoderResponse) => void;
}) {
  const [sort, setSort] = useState<CoderSort>(DEFAULT_CODER_SORT);
  const { counts } = useHandOver(client);
  const { change } = useCoderMutations(client);
  return (
    <>
      <CodersTable
        coders={sortCoders(coders, sort)}
        sort={sort}
        onSort={setSort}
        actions={(coder) => (
          <CoderActions
            coder={coder}
            units={counts(coder.coder).units}
            busy={change.isPending}
            onEdit={() => onOpen("edit", coder)}
            onHandOver={() => onOpen("give", coder)}
            onUnits={() => onOpen("units", coder)}
            // Blocking asks for the message first; unblocking is at once
            onBlock={(blocked) =>
              blocked ? onOpen("block", coder) : change.mutate({ coders: [coder.coder], blocked })
            }
            onDelete={() => onOpen("delete", coder)}
          />
        )}
      />
      {change.isError && <p className="text-xs text-destructive">{change.error.message}</p>}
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
