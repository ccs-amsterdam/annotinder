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
} from "../../../admin/queries";
import { HelpButton } from "../../../help/HelpButton";
import { ResetAnswersDialog, type ResetScope } from "../ResetAnswersDialog";
import { ConfirmDeleteDialog, DeleteByIdDialog, DeletionLog } from "./CoderDeletion";
import { sessionsTarget, type DeletionTarget } from "./deletionTarget";
import { DeletionRequests } from "./DeletionRequests";

/** Where the Coders page has its coders' data (`CodersData`): the notice of deletion requests links here. */
export const CODERS_DATA_ID = "coders-data";

/**
 * The coders' data, on the Coders page (docs/client.md §7): the requests
 * to delete answers (delete now, one or all, or later: then they stay
 * marked on the session), resetting answers, deleting a coder's data found
 * by who they are, and the deletion log.
 */
export function CodersData({ client }: { client: ResearcherApi }) {
  const requests = useDeletionRequestsQuery(client).data ?? [];
  const names = useCoderNames(client);
  const { remove, postpone } = useCoderDeletionMutations(client);
  const [deleting, setDeleting] = useState<DeletionTarget | null>(null);
  const [byId, setById] = useState(false);
  const [resetting, setResetting] = useState<ResetScope | null>(null);
  const deleteSessions = (selected: CoderProgress[]) => setDeleting(sessionsTarget(selected, names));

  return (
    <section id={CODERS_DATA_ID} className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-base font-medium">
          Coders&apos; data
          <HelpButton topic="coders-and-progress#deleting-a-coders-data" label="Help: coders' data">
            Reset answers to let coders code again, or delete a coder&apos;s data for good, for instance when they
            withdraw. A coder&apos;s own sessions are under Sessions… in their row&apos;s menu.
          </HelpButton>
        </h3>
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
    </section>
  );
}

/** The deletion log, once a coder's data was deleted. */
function DeletedCoders({ client }: { client: ResearcherApi }) {
  const deletions = useCoderDeletionPages(client);
  const search = useDeletionSearch(client);
  if (deletions.items.length === 0) return null;
  return <DeletionLog deletions={deletions.items} list={deletions.list} onSearch={(ids) => search.mutateAsync(ids)} />;
}
