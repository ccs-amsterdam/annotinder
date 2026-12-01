import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  OAUTH_LIFETIMES,
  OAUTH_OPT_IN_SCOPES,
  OAUTH_SCOPES,
  type OAuthApprove,
  type OAuthRequestInfo,
} from "@annotinder/contracts";
import { Bot, ShieldCheck } from "lucide-react";
import { ResearcherApiError, type ResearcherApi } from "../lib/api/httpResearcherApi";
import { SCOPE_TEXT } from "../lib/admin/apiScopes";
import { StudyPicker, type StudyChoice } from "../lib/components/admin/account/KeyFields";
import { Button } from "@/components/ui/button";

type OAuthScope = OAuthApprove["scopes"][number];

const reason = (err: unknown) =>
  err instanceof ResearcherApiError ? err.reason : err instanceof Error ? err.message : String(err);

/**
 * The consent page (docs/api/mcp.md): an AI application asks to work in the
 * researcher's studies. The researcher, logged in, chooses what it may do
 * (at most what it asked for), in which studies and for how long, and
 * allows it (with a recent second factor: the API asks for a new login if
 * needed), or denies it. Either way the browser goes back to the
 * application. Allowing makes an MCP key for it, in the account menu's API keys.
 */
export function ConnectPage({ client, requestId }: { client: ResearcherApi; requestId: string }) {
  const [info, setInfo] = useState<OAuthRequestInfo | null>(null);
  const [failed, setError] = useState<string | null>(null);
  const error = requestId ? failed : "This page opens when an AI assistant asks to connect: start from the assistant.";
  const [scopes, setScopes] = useState<OAuthScope[]>([]);
  const [studies, setStudies] = useState<StudyChoice[]>([]);
  const [chosen, setChosen] = useState<number[] | null>(null);
  const [lifetimeDays, setLifetimeDays] = useState<OAuthApprove["lifetimeDays"]>(30);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!requestId) return;
    client
      .getOAuthRequest(requestId)
      .then((loaded) => {
        setInfo(loaded);
        // Deploying and reading data are chosen, not given by default
        setScopes(OAUTH_SCOPES.filter((s) => loaded.scopes.includes(s) && !OAUTH_OPT_IN_SCOPES.includes(s)));
      })
      .catch((err: unknown) => setError(reason(err)));
    client
      .listStudies()
      .then((list) => setStudies(list.map(({ id, name }) => ({ id, name }))))
      .catch(() => setStudies([]));
  }, [client, requestId]);

  async function decide(allow: boolean) {
    setBusy(true);
    setError(null);
    try {
      const { redirectTo } = allow
        ? await client.approveOAuthRequest(requestId, { scopes, lifetimeDays, ...(chosen ? { studies: chosen } : {}) })
        : await client.denyOAuthRequest(requestId);
      window.location.assign(redirectTo);
    } catch (err) {
      setError(reason(err));
      setBusy(false);
    }
  }

  const asked = OAUTH_SCOPES.filter((s) => info?.scopes.includes(s));
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-5 p-6">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-leaf/15 text-leaf-strong">
          <Bot className="h-5 w-5" />
        </span>
        <div>
          <h1 className="font-heading text-xl font-bold">Connect an AI assistant</h1>
          {info && (
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{info.client.name}</span> wants to work in your studies.
            </p>
          )}
        </div>
      </div>

      {info && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg border border-border bg-card p-4 text-sm">
          <dt className="text-muted-foreground">Published by</dt>
          <dd className="font-medium">{info.client.verifiedHost ?? "unverified (registered by itself)"}</dd>
          <dt className="text-muted-foreground">Returns to</dt>
          <dd className="font-medium">{info.client.redirectHost}</dd>
          <dd className="col-span-2 mt-1 text-xs text-muted-foreground">
            The name is as the assistant states it. Allow it only if you started connecting it here, and it returns to
            the assistant you use.
          </dd>
        </dl>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      {info && (
        <>
          <fieldset className="flex flex-col gap-1.5 rounded-lg border border-border bg-card p-4 text-sm">
            <legend className="px-1 font-medium">It may</legend>
            {asked.map((scope) => (
              <label key={scope} className="flex items-start gap-2">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={scopes.includes(scope)}
                  onChange={(e) =>
                    setScopes((s) => OAUTH_SCOPES.filter((x) => (x === scope ? e.target.checked : s.includes(x))))
                  }
                />
                <span>
                  <span className="font-medium">{SCOPE_TEXT[scope].label}</span>
                  <span className="block text-muted-foreground">{SCOPE_TEXT[scope].description}</span>
                  {scope === "results:read" && (
                    <span className="block text-muted-foreground">
                      Only in studies whose ADMIN allowed AI access to their data (in the study&apos;s settings).
                    </span>
                  )}
                </span>
              </label>
            ))}
            <p className="mt-2 text-muted-foreground">
              It never sees your coders&apos; names, email addresses or participant ids, and can&apos;t do more than
              your role in a study, or the study itself, allows.
            </p>
            <div className="mt-2">
              <StudyPicker studies={studies} value={chosen} onChange={setChosen} />
            </div>
            <label className="mt-2 flex items-center gap-2">
              For
              <select
                className="h-8 rounded-md border border-input bg-background px-2 text-xs"
                value={lifetimeDays}
                onChange={(e) => setLifetimeDays(Number(e.target.value) as OAuthApprove["lifetimeDays"])}
              >
                {OAUTH_LIFETIMES.map((days) => (
                  <option key={days} value={days}>
                    {days} days
                  </option>
                ))}
              </select>
              <span className="text-muted-foreground">then you connect it again</span>
            </label>
          </fieldset>

          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              What the application reads (study names, designs, unit field names and counts, and with Read data what
              studies allow) goes to its AI provider, under that provider's terms, not this server's (
              <Link to="/about" className="underline">
                about this server
              </Link>
              ). Only allow assistants you trust. You can revoke access at any time: it is a key under API keys in your
              account menu.
            </span>
          </p>

          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => void decide(false)}>
              Deny
            </Button>
            <Button disabled={busy || scopes.length === 0 || chosen?.length === 0} onClick={() => void decide(true)}>
              Allow
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
