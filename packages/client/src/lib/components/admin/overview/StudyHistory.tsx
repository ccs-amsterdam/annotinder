import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { formatWhen } from "../../../admin/format";
import { changeBy, changeText } from "../../../admin/logText";
import { useStudyHistoryQuery } from "../../../admin/queries";

/** The Overview's button for the study's history: in a dialog, loaded only when opened. */
export function StudyHistoryButton({ client }: { client: ResearcherApi }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="sm" className="self-start text-muted-foreground" onClick={() => setOpen(true)}>
        Study history…
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[80vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Study history</DialogTitle>
            <DialogDescription>Who changed what in the study, and how.</DialogDescription>
          </DialogHeader>
          {open && <StudyHistory client={client} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * The study's history (docs/architecture.md "The study's
 * history"): who changed what, and how (the web, an API key, an AI
 * assistant), newest first, a page at a time.
 */
export function StudyHistory({ client }: { client: ResearcherApi }) {
  const history = useStudyHistoryQuery(client);
  const changes = history.data?.pages.flatMap((page) => page.changes) ?? [];
  if (history.isError) return <p className="text-xs text-destructive">{String(history.error)}</p>;
  return (
    <div className="flex flex-col gap-1">
      <ul className="flex flex-col divide-y divide-border text-xs">
        {changes.map((change) => (
          <li key={change.id} className="flex items-baseline justify-between gap-3 py-1.5">
            <span>
              <span className="text-foreground">{changeText(change)}</span>
              <span className="text-muted-foreground"> · {changeBy(change)}</span>
            </span>
            <span className="shrink-0 text-muted-foreground" title={new Date(change.at).toLocaleString()}>
              {formatWhen(change.at)}
            </span>
          </li>
        ))}
        {history.isSuccess && changes.length === 0 && (
          <li className="py-1.5 text-muted-foreground">No changes recorded yet.</li>
        )}
      </ul>
      {history.hasNextPage && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => void history.fetchNextPage()}
          disabled={history.isFetchingNextPage}
        >
          Show more
        </Button>
      )}
    </div>
  );
}
