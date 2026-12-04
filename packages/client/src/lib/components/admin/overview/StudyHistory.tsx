import { Button } from "@/components/ui/button";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { formatWhen } from "../../../admin/format";
import { changeBy, changeText } from "../../../admin/logText";
import { useStudyHistoryQuery } from "../../../admin/queries";

/**
 * The study's history on the Overview (docs/architecture.md "The study's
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
