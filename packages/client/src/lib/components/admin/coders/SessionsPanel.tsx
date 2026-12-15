import { useState } from "react";
import { RotateCcw, UserX } from "lucide-react";
import type { CoderProgress } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import {
  useCoderDeletionMutations,
  useCoderDeletionPages,
  useCoderNames,
  useDeletionRequestsQuery,
  useDeletionSearch,
  useSessionPages,
} from "../../../admin/queries";
import { HelpButton } from "../../../help/HelpButton";
import { ResetAnswersDialog, type ResetScope } from "../ResetAnswersDialog";
import { ConfirmDeleteDialog, DeleteByIdDialog, DeletionLog } from "./CoderDeletion";
import { sessionsTarget, type DeletionTarget } from "./deletionTarget";
import { coderName } from "./coderName";
import { SessionsTable } from "./SessionsTable";
import type { CoderNames } from "../../../admin/coderNames";
import { DeletionRequests } from "./DeletionRequests";
import { MoreButton, SearchBox } from "../listControls";

/**
 * The coder sessions, on the Coders page (docs/client.md §7): per session
 * the link, when it started and was last active, how it ended, and the units
 * finished per loop of the live design version; newest first, a page at a
 * time, and found by their coder. Requests to delete answers come first
 * (delete now, one or all, or later: then they stay marked on the row). Any
 * session's data can be deleted, or its answers reset.
 */
export function SessionsPanel({ client }: { client: ResearcherApi }) {
  const [q, setQ] = useState("");
  const sessions = useSessionPages(client, q);
  const requests = useDeletionRequestsQuery(client).data ?? [];
  const names = useCoderNames(client);
  const { remove, postpone } = useCoderDeletionMutations(client);
  const [deleting, setDeleting] = useState<DeletionTarget | null>(null);
  const [byId, setById] = useState(false);
  const [resetting, setResetting] = useState<ResetScope | null>(null);
  const deleteSessions = (selected: CoderProgress[]) => setDeleting(sessionsTarget(selected, names));
  const deleteCoder = (c: CoderProgress) => deleteSessions([c]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-lg font-medium">
          Sessions
          <HelpButton label="About sessions">
            A session is one coder&apos;s run through the study on a device; a coder can have several. Finished units
            count, per unit block of the live design, the units where the session answered every question there.
          </HelpButton>
        </h2>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => setResetting({ label: "" })}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset answers…
          </Button>
          <Button variant="outline" size="sm" onClick={() => setById(true)}>
            <UserX className="h-3.5 w-3.5" /> Delete a coder&apos;s data…
          </Button>
        </div>
      </div>

      <DeletionRequests
        coders={requests}
        names={names}
        postponing={postpone.isPending}
        onDelete={deleteSessions}
        onPostpone={(c) => postpone.mutate(c.id)}
      />

      {(q !== "" || sessions.items.length > 0) && (
        <SearchBox placeholder="Search sessions by coder" value={q} onChange={setQ} />
      )}
      <CoderSessions
        loading={sessions.list.isLoading}
        searched={q !== ""}
        coders={sessions.items}
        names={names}
        onReset={(c) => setResetting({ sessionIds: [c.id], label: coderName(c, names) })}
        onDelete={deleteCoder}
      />
      <MoreButton list={sessions.list} />

      <DeletedCoders client={client} />

      <ResetAnswersDialog client={client} scope={resetting} onClose={() => setResetting(null)} />
      <DeleteByIdDialog
        open={byId}
        names={names}
        onClose={() => setById(false)}
        onFound={(target) => {
          setById(false);
          setDeleting(target);
        }}
      />
      <ConfirmDeleteDialog
        target={deleting}
        busy={remove.isPending}
        error={remove.error instanceof Error ? remove.error.message : null}
        onClose={() => {
          remove.reset();
          setDeleting(null);
        }}
        onConfirm={(kept) => remove.mutate({ ...deleting!.select, ...kept }, { onSuccess: () => setDeleting(null) })}
      />
    </div>
  );
}

/** The sessions as a table; while loading and without any, a line that says so. */
function CoderSessions({
  loading,
  searched,
  ...table
}: {
  loading: boolean;
  /** The sessions are the ones a search found. */
  searched: boolean;
  coders: CoderProgress[];
  names: CoderNames;
  onReset: (coder: CoderProgress) => void;
  onDelete: (coder: CoderProgress) => void;
}) {
  if (loading) return <p className="text-sm text-muted-foreground">Loading sessions...</p>;
  if (table.coders.length === 0)
    return (
      <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
        {searched
          ? "No session's coder matches this search."
          : "No sessions yet. They appear here once coders open a link."}
      </p>
    );
  return <SessionsTable {...table} />;
}

/** The deletion log, once a coder's data was deleted. */
function DeletedCoders({ client }: { client: ResearcherApi }) {
  const deletions = useCoderDeletionPages(client);
  const search = useDeletionSearch(client);
  if (deletions.items.length === 0) return null;
  return <DeletionLog deletions={deletions.items} list={deletions.list} onSearch={(ids) => search.mutateAsync(ids)} />;
}
