import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  OAUTH_LIFETIMES,
  OAUTH_OPT_IN_SCOPES,
  oauthScopesFor,
  type ApiScope,
  type OAuthApprove,
  type OAuthRequestInfo,
} from "@annotinder/contracts";
import { Bot, Code, ShieldCheck, TriangleAlert } from "lucide-react";
import { ResearcherApiError, type ResearcherApi } from "../lib/api/httpResearcherApi";
import { SCOPE_TEXT, toggleScope } from "../lib/admin/apiScopes";
import { StudyPicker, type StudyChoice } from "../lib/components/admin/account/KeyFields";
import { Button } from "@/components/ui/button";

/** The scopes a request asked for that its key can get, in their usual order. */
const askedScopes = (info: OAuthRequestInfo | null): ApiScope[] =>
  info ? oauthScopesFor(info.audience).filter((s) => info.scopes.includes(s)) : [];

/** How the page names a scope: coders' personal data spelled out. */
const scopeLabel = (scope: ApiScope) =>
  scope === "coders:details"
    ? "Coders' personal data: names, email addresses, participant ids"
    : SCOPE_TEXT[scope].label;

const reason = (err: unknown) =>
  err instanceof ResearcherApiError ? err.reason : err instanceof Error ? err.message : String(err);

/** This page, to come back to after logging in. */
const thisPage = () => window.location.pathname + window.location.search;

/**
 * The consent page (docs/api/mcp.md): an application asks to work in the
 * researcher's studies, with an MCP key (an AI assistant, for `/api/mcp`) or
 * an API key (e.g. an R package, for the API): the request's `audience`.
 * Allowing needs a recent login with a second factor, so the page asks for
 * it first, before the researcher chooses (a login on the way keeps the
 * request: loading it renews its time). The researcher then chooses what it
 * may do (at most what it asked for), in which studies and for how long,
 * and allows it, or denies it. Either way the browser goes back to the
 * application. Allowing makes a key for it, in the account menu's API keys.
 */
export function ConnectPage({ client, requestId }: { client: ResearcherApi; requestId: string }) {
  const [info, setInfo] = useState<OAuthRequestInfo | null>(null);
  const [failed, setError] = useState<string | null>(null);
  const error = requestId ? failed : "This page opens when an application asks to connect: start from the application.";
  // Whether sensitive actions work now without logging in again (null: not known yet)
  const [fresh, setFresh] = useState<boolean | null>(null);
  const [scopes, setScopes] = useState<ApiScope[]>([]);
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
        // All it asked for but creating studies and coders' personal data, which are chosen (a study
        // limits an MCP key by its AI policy)
        setScopes(askedScopes(loaded).filter((s) => !OAUTH_OPT_IN_SCOPES.includes(s)));
      })
      .catch((err: unknown) => setError(reason(err)));
    client
      .listStudies()
      .then((list) => setStudies(list.map(({ id, name }) => ({ id, name }))))
      .catch(() => setStudies([]));
    client
      .getMe()
      .then((me) => {
        const until = me.twoFactor.freshUntil;
        setFresh(until !== null && new Date(until) > new Date());
      })
      // Unknown: allowing asks for a login if needed (ResearcherGate)
      .catch(() => setFresh(true));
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

  const asked = askedScopes(info);
  const mcp = info?.audience !== "api";
  const personalData = asked.includes("coders:details");
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-5 p-6">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-leaf/15 text-leaf-strong">
          {mcp ? <Bot className="h-5 w-5" /> : <Code className="h-5 w-5" />}
        </span>
        <div>
          <h1 className="font-heading text-xl font-bold">
            {mcp ? "Connect an AI assistant" : "Connect an application"}
          </h1>
          {info && (
            <p className="text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{info.client.name}</span> wants to work in your studies,
              with {mcp ? "an MCP key (for AI assistants)" : "an API key (for scripts and packages, like R)"}.
            </p>
          )}
        </div>
      </div>

      {info && fresh === false && (
        <div
          role="status"
          className="flex flex-col gap-2 rounded-lg border border-amber-500/50 bg-amber-500/10 p-4 text-sm"
        >
          <span>
            Connecting it needs a recent login with your second factor. Confirm it&apos;s you first: you come back here
            to choose what it may do.
          </span>
          <div>
            <Button size="sm" onClick={() => window.location.assign(client.loginUrl(thisPage(), { stepUp: true }))}>
              <ShieldCheck className="mr-2 h-4 w-4" /> Confirm it&apos;s you
            </Button>
          </div>
        </div>
      )}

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
                  onChange={(e) => setScopes((s) => toggleScope(s, scope, e.target.checked))}
                />
                <span>
                  <span className="font-medium">{scopeLabel(scope)}</span>
                  <span className="block text-muted-foreground">{SCOPE_TEXT[scope].description}</span>
                </span>
              </label>
            ))}
            {personalData && (
              <p className="mt-1 flex items-start gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-2 text-xs">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Tick coders&apos; personal data only if the application needs it: it then downloads who your coders
                  are and keeps that where it runs, outside this server. You are responsible for that data.
                </span>
              </p>
            )}
            {mcp && (
              <p className="mt-2 font-medium">
                What this client can do in a study is also limited by that study&apos;s AI settings.
              </p>
            )}
            <p className="mt-2 text-muted-foreground">
              {personalData
                ? "It sees your coders' names, email addresses and participant ids only if you tick that,"
                : "It never sees your coders' names, email addresses or participant ids,"}{" "}
              and can&apos;t do more than your role in a study, or the study itself, allows.
              {mcp ? " A study it creates starts with AI that can design and manage only." : ""}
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
            {mcp ? (
              <span>
                What the assistant reads (study names, designs, unit field names and counts, and the data studies&apos;
                AI policies allow) goes to its AI provider, under that provider&apos;s terms, not this server&apos;s (
                <Link to="/about" className="underline">
                  about this server
                </Link>
                ). Only allow assistants you trust. You can revoke access at any time: it is a key under API keys in
                your account menu.
              </span>
            ) : (
              <span>
                The application gets what you allow, as a script with an API key would, and keeps it where it runs. Only
                allow applications you trust. You can revoke access at any time: it is a key under API keys in your
                account menu.
              </span>
            )}
          </p>

          <div className="flex justify-end gap-2">
            <Button variant="outline" disabled={busy} onClick={() => void decide(false)}>
              Deny
            </Button>
            <Button
              disabled={busy || fresh === false || scopes.length === 0 || chosen?.length === 0}
              onClick={() => void decide(true)}
            >
              Allow
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
