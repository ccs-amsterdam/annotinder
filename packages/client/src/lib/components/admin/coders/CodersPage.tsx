import { useState } from "react";
import { UserPlus, Users } from "lucide-react";
import { type CoderKind, type CoderResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { DEFAULT_CODER_SORT, codersOfKind, sortCoders, type CoderSort } from "../../../admin/codersTable";
import { useCoderDeletionMutations, useCodersQuery, useSetGroupsQuery, useWhoCodes } from "../../../admin/queries";
import { HelpButton } from "../../../help/HelpButton";
import { Button } from "@/components/ui/button";
import { CoderSetDialog } from "../session/CoderSetDialog";
import { AddCodersDialog } from "./AddCodersDialog";
import { CoderActions } from "./CoderActions";
import { ConfirmDeleteDialog } from "./CoderDeletion";
import { deletionTarget } from "./deletionTarget";
import { DistributionSection } from "./DistributionSection";
import { coderNames } from "../../../admin/coderNames";
import { CodersTable } from "./CodersTable";
import { EditCoderDialog } from "./EditCoderDialog";
import { SessionsPanel } from "./SessionsPanel";
import { SignupSettings } from "./SignupSettings";
import { UnassignedNotice } from "./UnassignedNotice";
import { UnusedExpertsNotice } from "./UnusedExpertsNotice";
import { CoderSetsRow, UnassignedSets } from "./sets/CoderSetsRow";
import { useSetBoxes } from "./sets/useSetBoxes";

/** What is open on top of the page. */
type Open = { dialog: "add" | "set" } | { dialog: "edit" | "delete"; coder: CoderResponse } | null;

/** The page's tabs: the coders (live: about people) and which units they get (a draft: about the study). */
type Tab = "coders" | "distribution";

/**
 * The Coders page (docs/client.md §7, "Coders"), in two tabs. Coders
 * (live): the study's coders of the kind that codes (`useWhoCodes`: the
 * draft design's before the first deploy, the study's fixed kind after),
 * with their units and progress and, for expert coders, their sets; adding
 * expert coders, making coder sets, giving sets to coders, and deleting a
 * coder; whether coders sign themselves up and get sets as they come
 * (`SignupSettings`); the coder sessions. Distribution (a draft): which units coders
 * get (`DistributionSection`). Expert coders the design doesn't use are
 * never out of sight (`UnusedExpertsNotice`).
 */
export function CodersPage({ client }: { client: ResearcherApi }) {
  const kind = useWhoCodes(client)?.kind;
  const [tab, setTab] = useState<Tab>("coders");
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div role="tablist" aria-label="Coders page" className="flex gap-1 border-b">
        <TabButton tab="coders" current={tab} onSelect={setTab}>
          Coders
        </TabButton>
        <TabButton tab="distribution" current={tab} onSelect={setTab}>
          Distribution
        </TabButton>
      </div>
      {tab === "coders" ? <CodersTab client={client} /> : kind && <DistributionSection client={client} kind={kind} />}
    </div>
  );
}

const TAB_INFO: Record<Tab, string> = {
  coders: "Who codes: live, changes reach coders right away",
  distribution: "Which units coders get: a draft, deploying applies it",
};

function TabButton({
  tab,
  current,
  onSelect,
  children,
}: {
  tab: Tab;
  current: Tab;
  onSelect: (tab: Tab) => void;
  children: React.ReactNode;
}) {
  const selected = tab === current;
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      title={TAB_INFO[tab]}
      onClick={() => onSelect(tab)}
      className={`-mb-px border-b-2 px-3 py-1.5 text-sm ${selected ? "border-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground"}`}
    >
      {children}
    </button>
  );
}

/** The Coders tab: the coders with their sets, the sets without a coder, and the sessions. */
function CodersTab({ client }: { client: ResearcherApi }) {
  const who = useWhoCodes(client);
  const kind = who?.kind;
  const codersQuery = useCodersQuery(client);
  const all = codersQuery.data?.coders ?? [];
  const groups = useSetGroupsQuery(client).data ?? [];
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);

  return (
    <>
      <section data-guide="coders-table" className="flex flex-col gap-3">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-lg font-medium">
            Coders <HelpButton topic="coders-and-progress" label="Help: coders" />
          </h2>
          {kind === "expert" && (
            <div className="flex gap-2">
              <Button
                data-guide="add-coders"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => setOpen({ dialog: "add" })}
              >
                <UserPlus className="h-3.5 w-3.5" /> Add coders
              </Button>
              <Button
                data-guide="make-coder-set"
                size="sm"
                className="gap-1.5"
                onClick={() => setOpen({ dialog: "set" })}
              >
                <Users className="h-3.5 w-3.5" /> Make coder sets
              </Button>
            </div>
          )}
        </header>
        {kind === "expert" && <SignupSettings client={client} />}
        <UnassignedNotice client={client} />
        {who && who.kind !== "expert" && <UnusedExpertsNotice client={client} kind={who.kind} />}
        {kind === null ? (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            Who codes isn&apos;t chosen yet: choose expert coders or a crowd in the design (Who codes). The coders
            appear here.
          </p>
        ) : kind && !codersQuery.isLoading ? (
          <KindCoders
            client={client}
            kind={kind}
            coders={codersOfKind(all, kind)}
            onEdit={(coder) => setOpen({ dialog: "edit", coder })}
            onDelete={(coder) => setOpen({ dialog: "delete", coder })}
          />
        ) : (
          <p className="text-sm text-muted-foreground">Loading coders…</p>
        )}
      </section>

      <SessionsPanel client={client} />

      {open?.dialog === "add" && <AddCodersDialog client={client} existing={all} onClose={close} />}
      {open?.dialog === "set" && <CoderSetDialog client={client} groups={groups} onDone={close} />}
      {open?.dialog === "edit" && <EditCoderDialog client={client} coder={open.coder} onClose={close} />}
      <DeleteCoder client={client} coder={open?.dialog === "delete" ? open.coder : null} onClose={close} />
    </>
  );
}

const NO_CODERS: Record<CoderKind, string> = {
  expert: "No expert coders yet. Add coders, then make coder sets and give them to the coders.",
  crowd: "No coders yet. A crowd's coders appear here when they start, one for each participant id from the link.",
};

/** The coders of one kind as a sortable table, with each row's actions. */
function KindCoders({
  client,
  kind,
  coders,
  onEdit,
  onDelete,
}: {
  client: ResearcherApi;
  kind: CoderKind;
  coders: CoderResponse[];
  onEdit: (coder: CoderResponse) => void;
  onDelete: (coder: CoderResponse) => void;
}) {
  const [sort, setSort] = useState<CoderSort>(DEFAULT_CODER_SORT);
  const boxes = useSetBoxes(client, kind === "expert" ? coders : []);
  const withSets = kind === "expert" && boxes.sets.length > 0;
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
          <CoderActions coder={coder} onEdit={() => onEdit(coder)} onDelete={() => onDelete(coder)} />
        )}
        below={
          withSets
            ? (coder) => (
                <CoderSetsRow
                  coder={coder}
                  sets={boxes.sets}
                  actions={boxes.actions}
                  onDrop={(set) => boxes.drop(set, coder.coder)}
                />
              )
            : undefined
        }
      />
      {withSets && <UnassignedSets sets={boxes.sets} actions={boxes.actions} onDrop={(set) => boxes.drop(set, null)} />}
      {boxes.error && <p className="text-xs text-destructive">{boxes.error.message}</p>}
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
