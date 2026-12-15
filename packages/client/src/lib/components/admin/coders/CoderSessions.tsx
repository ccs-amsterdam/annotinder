import { useState } from "react";
import { coderLabel, type CoderProgress, type CoderResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useCoderDeletionMutations, useCoderNames, useSessionPages } from "../../../admin/queries";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ResetAnswersDialog, type ResetScope } from "../ResetAnswersDialog";
import { ConfirmDeleteDialog } from "./CoderDeletion";
import { sessionsTarget, type DeletionTarget } from "./deletionTarget";
import { coderName } from "./coderName";
import { SessionsTable } from "./SessionsTable";
import { MoreButton } from "../listControls";

/**
 * A coder's sessions, from their row's menu on the Coders page
 * (docs/client.md §7): per session the link, when it started and was last
 * active, how it ended, and the units finished per loop of the live design
 * version; newest first, a page at a time. A session's answers can be reset,
 * or its data deleted.
 */
export function CoderSessionsDialog({
  client,
  coder,
  onClose,
}: {
  client: ResearcherApi;
  coder: CoderResponse;
  onClose: () => void;
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Sessions of {coderLabel(coder)}</DialogTitle>
          <DialogDescription>
            A session is one run through the study on a device; a coder can have several. Finished units count, per unit
            block of the live design, the units where the session answered every question there.
          </DialogDescription>
        </DialogHeader>
        <SessionsList client={client} coder={coder.coder} />
      </DialogContent>
    </Dialog>
  );
}

/** The sessions of one coder (by id) as a table, with resetting a session's answers and deleting its data. */
export function SessionsList({ client, coder }: { client: ResearcherApi; coder: string }) {
  const sessions = useSessionPages(client, coder);
  const names = useCoderNames(client);
  const { remove } = useCoderDeletionMutations(client);
  const [deleting, setDeleting] = useState<DeletionTarget | null>(null);
  const [resetting, setResetting] = useState<ResetScope | null>(null);
  const onDelete = (session: CoderProgress) => setDeleting(sessionsTarget([session], names));
  const onReset = (session: CoderProgress) =>
    setResetting({ sessionIds: [session.id], label: coderName(session, names) });

  return (
    <div className="flex flex-col gap-2">
      {sessions.list.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading sessions...</p>
      ) : sessions.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No sessions.</p>
      ) : (
        <SessionsTable coders={sessions.items} names={names} onReset={onReset} onDelete={onDelete} />
      )}
      <MoreButton list={sessions.list} />
      <ResetAnswersDialog client={client} scope={resetting} onClose={() => setResetting(null)} />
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
