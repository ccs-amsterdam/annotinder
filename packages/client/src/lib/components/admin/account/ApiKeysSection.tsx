import { type ReactNode, useCallback, useEffect, useState } from "react";
import type { ApiKeyCreated, ApiKeyResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Lists, creates and revokes the researcher's API keys (for R, Python and
 * other scripts), on the Sessions and API keys page. `secondFactorNote`: the
 * login has no second factor, which creating and revoking need, so these
 * are off and the note says how to get one.
 */
export function ApiKeysSection({ client, secondFactorNote }: { client: ResearcherApi; secondFactorNote: ReactNode }) {
  const [keys, setKeys] = useState<ApiKeyResponse[] | null>(null);
  const [label, setLabel] = useState("");
  const [created, setCreated] = useState<ApiKeyCreated | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  async function create() {
    setError(null);
    try {
      setCreated(await client.createApiKey(label.trim() || "API key"));
      setLabel("");
      await reload();
    } catch (err) {
      setError(String(err));
    }
  }

  async function revoke(id: number) {
    if (!confirm("Revoke this key? Scripts using it stop working.")) return;
    await client.revokeApiKey(id).catch((err: unknown) => setError(String(err)));
    await reload();
  }

  return (
    <section aria-labelledby="api-keys" className="flex flex-col gap-3">
      <div>
        <h2 id="api-keys" className="text-lg font-semibold">
          API keys
        </h2>
        <p className="text-sm text-muted-foreground">
          For scripts (R, Python) and other systems: they act as you, in every study you have a role in.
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
      <div className="flex gap-2">
        <Input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="What is it for? e.g. laptop R scripts"
          disabled={!!secondFactorNote}
        />
        <Button onClick={create} disabled={!!secondFactorNote}>
          Create
        </Button>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
      <ul className="flex flex-col divide-y divide-border text-xs">
        {keys?.map((key) => (
          <li key={key.id} className="flex items-center justify-between gap-2 py-2">
            <span>
              <span className="font-medium">{key.label}</span>{" "}
              <code className="text-muted-foreground">{key.prefix}…</code>
              <span className="block text-muted-foreground">
                {key.revokedAt
                  ? `revoked ${new Date(key.revokedAt).toLocaleDateString()}`
                  : `last used ${key.lastUsed ? new Date(key.lastUsed).toLocaleDateString() : "never"}`}
              </span>
            </span>
            {!key.revokedAt && (
              <Button variant="ghost" size="sm" onClick={() => revoke(key.id)} disabled={!!secondFactorNote}>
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
