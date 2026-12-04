import { Button } from "@/components/ui/button";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { formatWhen } from "../../../admin/format";
import { activityLine } from "../../../admin/logText";
import { useAccountActivityQuery } from "../../../admin/queries";

import { panelClass } from "./panel";
/**
 * Recent account activity (docs/security.md "Logs and retention"): the
 * user's security log of the last 90 days in plain words, newest first, so
 * they notice what they didn't do.
 */
export function AccountActivity({ client }: { client: ResearcherApi }) {
  const activity = useAccountActivityQuery(client);
  const entries = activity.data?.pages.flatMap((page) => page.events) ?? [];
  return (
    <section aria-labelledby="account-activity" className={panelClass}>
      <div>
        <h2 id="account-activity" className="text-lg font-semibold">
          Recent account activity
        </h2>
        <p className="text-sm text-muted-foreground">
          Logins, keys and sensitive actions of the last 90 days. Something you don't recognize? End your sessions,
          revoke your keys, and change your password at your login provider.
        </p>
      </div>
      {activity.error && <p className="text-xs text-destructive">{String(activity.error)}</p>}
      <ul className="flex flex-col divide-y divide-border text-xs">
        {entries.map((entry) => (
          <li key={entry.id} className="flex items-baseline justify-between gap-3 py-1.5">
            <span>{activityLine(entry)}</span>
            <span className="shrink-0 text-muted-foreground" title={new Date(entry.at).toLocaleString()}>
              {formatWhen(entry.at)}
            </span>
          </li>
        ))}
        {activity.isSuccess && entries.length === 0 && (
          <li className="py-1.5 text-muted-foreground">Nothing in the last 90 days.</li>
        )}
      </ul>
      {activity.hasNextPage && (
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={() => void activity.fetchNextPage()}
          disabled={activity.isFetchingNextPage}
        >
          Show more
        </Button>
      )}
    </section>
  );
}
