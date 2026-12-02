import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import {
  API_KEY_LIFETIMES,
  API_SCOPES,
  type ApiKeyCreated,
  type ApiKeyListed,
  type ApiKeyResponse,
  type ApiKeyWrite,
  type ApiScope,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useConfirm } from "../../../hooks/useConfirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SCOPE_TEXT, expiryText, keyActive, keyClientText, keyStudiesText } from "../../../admin/apiScopes";
import { selectClass } from "../server/shared";
import { KeyEditor } from "./KeyEditor";
import { KeyUsage } from "./KeyUsage";
import { ScopeChecks, StudyPicker, type StudyChoice } from "./KeyFields";

/**
 * Lists, creates, edits and revokes the researcher's keys on the Sessions
 * and API keys page: API keys (made here, for R, Python and other clients)
 * and MCP keys (made by connecting an AI application), with their scopes,
 * studies and expiry. `secondFactorNote`: the login has no second factor,
 * which creating and revoking need, so these are off and the note says how
 * to get one.
 */
export function ApiKeysSection({ client, secondFactorNote }: { client: ResearcherApi; secondFactorNote: ReactNode }) {
  const [keys, setKeys] = useState<ApiKeyListed[] | null>(null);
  const confirm = useConfirm();
  const [studies, setStudies] = useState<StudyChoice[]>([]);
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
    client
      .listStudies()
      .then((list) => setStudies(list.map(({ id, name }) => ({ id, name }))))
      .catch((err: unknown) => setError(String(err)));
  }, [client, reload]);

  /** Makes a key; whether it was made. */
  async function create(body: ApiKeyWrite): Promise<boolean> {
    setError(null);
    try {
      setCreated(await client.createApiKey(body));
      await reload();
      return true;
    } catch (err) {
      setError(String(err));
      return false;
    }
  }

  async function revoke(key: ApiKeyResponse) {
    const who = key.client ? `${key.client} loses access.` : "Scripts using it stop working.";
    if (!(await confirm({ title: "Revoke this key?", text: who, confirmLabel: "Revoke", destructive: true }))) return;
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
          API keys are for scripts (R, Python) and other systems; MCP keys are made when you connect an AI application.
          Both act as you, in the studies they reach, within their scopes and what each study allows.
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
      <NewKeyForm studies={studies} off={off} onCreate={create} />
      {error && <p className="text-xs text-destructive">{error}</p>}
      <KeyList client={client} keys={keys} studies={studies} off={off} onChanged={reload} onRevoke={revoke} />
    </section>
  );
}

/** The form for a new API key: label, scopes, studies and expiry. */
function NewKeyForm({
  studies,
  off,
  onCreate,
}: {
  studies: readonly StudyChoice[];
  off: boolean;
  onCreate: (body: ApiKeyWrite) => Promise<boolean>;
}) {
  const [label, setLabel] = useState("");
  // The usual script: reading studies and their data
  const [scopes, setScopes] = useState<ApiScope[]>(["studies:read", "results:read"]);
  const [chosen, setChosen] = useState<number[] | null>(null);
  const [expiresInDays, setExpiresInDays] = useState<ApiKeyWrite["expiresInDays"]>(90);

  async function create() {
    const body = { label: label.trim() || "API key", scopes, expiresInDays };
    if (await onCreate(chosen ? { ...body, studies: chosen } : body)) setLabel("");
  }

  return (
    <fieldset className="flex flex-col gap-2" disabled={off}>
      <Input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="What is it for? e.g. laptop R scripts"
        aria-label="Label"
      />
      <ScopeChecks options={API_SCOPES} value={scopes} onChange={setScopes} />
      <StudyPicker studies={studies} value={chosen} onChange={setChosen} />
      <div className="flex items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-xs">
          Expires
          <select
            className={selectClass}
            value={expiresInDays ?? "never"}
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
        <Button onClick={() => void create()} disabled={off || scopes.length === 0 || chosen?.length === 0}>
          Create
        </Button>
      </div>
    </fieldset>
  );
}

/** The user's keys, each with its scopes, studies and state, to edit or revoke. */
function KeyList({
  client,
  keys,
  studies,
  off,
  onChanged,
  onRevoke,
}: {
  client: ResearcherApi;
  keys: ApiKeyListed[] | null;
  studies: readonly StudyChoice[];
  off: boolean;
  onChanged: () => Promise<void>;
  onRevoke: (key: ApiKeyResponse) => Promise<void>;
}) {
  const [editing, setEditing] = useState<number | null>(null);
  const names = useMemo(() => new Map(studies.map((s) => [s.id, s.name])), [studies]);
  return (
    <ul className="flex flex-col divide-y divide-border text-xs">
      {keys?.map((key) => (
        <li key={key.id} className="py-2">
          <div className="flex items-center justify-between gap-2">
            <span>
              <span className="font-medium">{key.label}</span>{" "}
              <code className="text-muted-foreground">{key.prefix}…</code>
              <span className="block text-muted-foreground">
                {key.scopes.map((s) => SCOPE_TEXT[s].label).join(", ")} · {keyClientText(key)}
              </span>
              <span className="block text-muted-foreground">In {keyStudiesText(key, names)}</span>
              <span className="block text-muted-foreground">
                {key.revokedAt
                  ? `revoked ${new Date(key.revokedAt).toLocaleDateString()}`
                  : `${expiryText(key)} · last used ${key.lastUsed ? new Date(key.lastUsed).toLocaleDateString() : "never"}${key.lastAddress ? ` from ${key.lastAddress}` : ""}`}
              </span>
              {!key.revokedAt && <KeyUsage usage={key.usage} />}
            </span>
            <span className="flex shrink-0 gap-1">
              {keyActive(key) && (
                <Button variant="ghost" size="sm" onClick={() => setEditing(editing === key.id ? null : key.id)}>
                  Edit
                </Button>
              )}
              {!key.revokedAt && (
                <Button variant="ghost" size="sm" onClick={() => void onRevoke(key)} disabled={off}>
                  Revoke
                </Button>
              )}
            </span>
          </div>
          {editing === key.id && (
            <KeyEditor
              client={client}
              apiKey={key}
              studies={studies}
              onDone={(saved) => {
                setEditing(null);
                if (saved) void onChanged();
              }}
            />
          )}
        </li>
      ))}
      {keys?.length === 0 && <li className="py-2 text-muted-foreground">No keys yet.</li>}
    </ul>
  );
}
