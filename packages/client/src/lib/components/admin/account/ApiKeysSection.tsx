import { type ReactNode, useCallback, useEffect, useState } from "react";
import {
  API_KEY_LIFETIMES,
  API_SCOPES,
  type ApiKeyCreated,
  type ApiKeyResponse,
  type ApiKeyWrite,
  type ApiScope,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SCOPE_TEXT, expiryText, keyClientText } from "../../../admin/apiScopes";
import { selectClass } from "../server/shared";

/**
 * Lists, creates and revokes the researcher's API keys (for R, Python and
 * other scripts, and AI assistants), with their scopes and expiry, on the
 * Sessions and API keys page. `secondFactorNote`: the login has no second
 * factor, which creating and revoking need, so these are off and the note
 * says how to get one.
 */
export function ApiKeysSection({ client, secondFactorNote }: { client: ResearcherApi; secondFactorNote: ReactNode }) {
  const [keys, setKeys] = useState<ApiKeyResponse[] | null>(null);
  const [label, setLabel] = useState("");
  // The usual script: reading studies and their data
  const [scopes, setScopes] = useState<ApiScope[]>(["studies:read", "results:read"]);
  const [expiresInDays, setExpiresInDays] = useState<ApiKeyWrite["expiresInDays"]>(90);
  const [created, setCreated] = useState<ApiKeyCreated | null>(null);
  const [error, setError] = useState<string | null>(null);
  const off = !!secondFactorNote;

  const reload = useCallback(
    () =>
      client
        .listApiKeys()
        .then(setKeys)
        .catch((err: unknown) => setError(String(err))),
    [client],
  );
  useEffect(() => {
    void reload();
  }, [reload]);

  const toggle = (scope: ApiScope, on: boolean) =>
    setScopes((s) => API_SCOPES.filter((x) => (x === scope ? on : s.includes(x))));

  async function create() {
    setError(null);
    try {
      setCreated(await client.createApiKey({ label: label.trim() || "API key", scopes, expiresInDays }));
      setLabel("");
      await reload();
    } catch (err) {
      setError(String(err));
    }
  }

  async function revoke(key: ApiKeyResponse) {
    const who = key.client ? `${key.client} loses access.` : "Scripts using it stop working.";
    if (!confirm(`Revoke this key? ${who}`)) return;
    await client.revokeApiKey(key.id).catch((err: unknown) => setError(String(err)));
    await reload();
  }

  return (
    <section aria-labelledby="api-keys" className="flex flex-col gap-3">
      <div>
        <h2 id="api-keys" className="text-lg font-semibold">
          API keys
        </h2>
        <p className="text-sm text-muted-foreground">
          For scripts (R, Python), other systems and AI assistants: they act as you, in every study you have a role in,
          within the key&apos;s scopes.
        </p>
      </div>
      {created && (
        <div className="flex flex-col gap-1 rounded-md border border-border bg-muted/40 p-3">
          <p className="text-xs font-semibold">Copy this key now: it won't be shown again.</p>
          <code className="text-xs break-all">{created.key}</code>
        </div>
      )}
      {secondFactorNote && (
        <div className="flex flex-col gap-1">
          <p className="text-sm">Creating and revoking API keys needs a login with a second factor.</p>
          {secondFactorNote}
        </div>
      )}
      <div className="flex flex-col gap-2">
        <Input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="What is it for? e.g. laptop R scripts"
          aria-label="Label"
          disabled={off}
        />
        <fieldset className="flex flex-col gap-1 text-xs" disabled={off}>
          <legend className="mb-1 font-medium">It may</legend>
          {API_SCOPES.map((scope) => (
            <label key={scope} className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={scopes.includes(scope)}
                onChange={(e) => toggle(scope, e.target.checked)}
              />
              <span>
                <span className="font-medium">{SCOPE_TEXT[scope].label}</span>{" "}
                <span className="text-muted-foreground">{SCOPE_TEXT[scope].description}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="flex items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs">
            Expires
            <select
              className={selectClass}
              value={expiresInDays ?? "never"}
              disabled={off}
              onChange={(e) =>
                setExpiresInDays(e.target.value === "never" ? null : (Number(e.target.value) as 30 | 90 | 365))
              }
            >
              {API_KEY_LIFETIMES.map((days) => (
                <option key={days} value={days}>
                  in {days} days
                </option>
              ))}
              <option value="never">never (until revoked)</option>
            </select>
          </label>
          <Button onClick={create} disabled={off || scopes.length === 0}>
            Create
          </Button>
        </div>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <ul className="flex flex-col divide-y divide-border text-xs">
        {keys?.map((key) => (
          <li key={key.id} className="flex items-center justify-between gap-2 py-2">
            <span>
              <span className="font-medium">{key.label}</span>{" "}
              <code className="text-muted-foreground">{key.prefix}…</code>
              <span className="block text-muted-foreground">
                {key.scopes.map((s) => SCOPE_TEXT[s].label).join(", ")} · {keyClientText(key)}
              </span>
              <span className="block text-muted-foreground">
                {key.revokedAt
                  ? `revoked ${new Date(key.revokedAt).toLocaleDateString()}`
                  : `${expiryText(key)} · last used ${key.lastUsed ? new Date(key.lastUsed).toLocaleDateString() : "never"}`}
              </span>
            </span>
            {!key.revokedAt && (
              <Button variant="ghost" size="sm" onClick={() => revoke(key)} disabled={off}>
                Revoke
              </Button>
            )}
          </li>
        ))}
        {keys?.length === 0 && <li className="py-2 text-muted-foreground">No keys yet.</li>}
      </ul>
    </section>
  );
}
