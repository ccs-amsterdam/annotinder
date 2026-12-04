import type { LoginSession } from "@annotinder/contracts";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { formatWhen, httpsUrl } from "../../../admin/format";
import { useEndLoginSessionsMutation, useLoginSessionsQuery } from "../../../admin/queries";

import { panelClass } from "./panel";
/**
 * The browsers the user is logged in on (docs/security.md "The sessions
 * page"): each but this one can be ended, or all of them at once; this one
 * ends with Log out. `accountUrl`: the login provider's account settings,
 * where the user sees and ends their sessions there too.
 */
export function LoginSessions({ client, accountUrl }: { client: ResearcherApi; accountUrl: string | null }) {
  const sessions = useLoginSessionsQuery(client);
  const end = useEndLoginSessionsMutation(client);
  const others = sessions.data?.filter((s) => !s.current).length ?? 0;
  const settings = httpsUrl(accountUrl);
  return (
    <section aria-labelledby="browser-sessions" className={panelClass}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="browser-sessions" className="text-lg font-semibold">
            Browser sessions
          </h2>
          <p className="text-sm text-muted-foreground">Where you are logged in. End any you don't recognize.</p>
        </div>
        {others > 0 && (
          <Button variant="outline" size="sm" onClick={() => end.mutate("others")} disabled={end.isPending}>
            End all other sessions
          </Button>
        )}
      </div>
      {(sessions.error ?? end.error) && (
        <p className="text-xs text-destructive">{String(sessions.error ?? end.error)}</p>
      )}
      <ul className="flex flex-col divide-y divide-border text-xs">
        {sessions.data?.map((session) => (
          <SessionRow key={session.id} session={session} onEnd={() => end.mutate(session.id)} ending={end.isPending} />
        ))}
      </ul>
      {settings && (
        <p className="text-xs text-muted-foreground">
          You can also see and end sessions at your login provider:{" "}
          <a
            href={settings}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline"
          >
            Account settings <ExternalLink className="h-3 w-3" />
          </a>
        </p>
      )}
    </section>
  );
}

/** One session: its browser, when it started and was last used, and End (not for this one). */
function SessionRow({ session, onEnd, ending }: { session: LoginSession; onEnd: () => void; ending: boolean }) {
  return (
    <li className="flex items-center justify-between gap-2 py-2">
      <span>
        <span className="font-medium">{session.device ?? "Unknown browser"}</span>
        {session.current && (
          <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold">This browser</span>
        )}
        <span className="block text-muted-foreground">
          logged in {formatWhen(session.created)}
          {session.address && ` from ${session.address}`} · last active {formatWhen(session.lastActive)}
          {session.mfa && " · with second factor"}
        </span>
      </span>
      {!session.current && (
        <Button variant="ghost" size="sm" onClick={onEnd} disabled={ending}>
          End
        </Button>
      )}
    </li>
  );
}
