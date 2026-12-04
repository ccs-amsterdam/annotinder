import { HelpButton } from "../../../help/HelpButton";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import type { ApiKeyListed, ApiKeyResponse, ApiKeyWrite } from "@annotinder/contracts";
import { Plus } from "lucide-react";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useConfirm } from "../../../hooks/useConfirm";
import { Button } from "@/components/ui/button";
import { KeyList } from "./KeyList";
import { NewKeyDialog } from "./NewKeyDialog";
import type { StudyChoice } from "./KeyFields";
import { panelClass } from "./panel";

/**
 * Lists, creates, edits and revokes the researcher's keys on the Sessions
 * and API keys page: API keys (made here, in a dialog, for R, Python and
 * other clients) and MCP keys (made by connecting an AI assistant), with
 * their scopes, studies and expiry. `secondFactorNote`: the login has no
 * second factor, which creating and revoking need, so these are off and the
 * note says how to get one.
 */
export function ApiKeysSection({ client, secondFactorNote }: { client: ResearcherApi; secondFactorNote: ReactNode }) {
  const [keys, setKeys] = useState<ApiKeyListed[] | null>(null);
  const confirm = useConfirm();
  const [studies, setStudies] = useState<StudyChoice[]>([]);
  const [creating, setCreating] = useState(false);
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

  async function create(body: ApiKeyWrite) {
    const created = await client.createApiKey(body);
    await reload();
    return created;
  }

  async function revoke(key: ApiKeyResponse) {
    const who = key.client ? `${key.client} loses access.` : "Scripts using it stop working.";
    if (!(await confirm({ title: "Revoke this key?", text: who, confirmLabel: "Revoke", destructive: true }))) return;
    await client.revokeApiKey(key.id).catch((err: unknown) => setError(String(err)));
    await reload();
  }

  return (
    <section aria-labelledby="api-keys" className={panelClass}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="max-w-md">
          <h2 id="api-keys" className="text-lg font-semibold">
            API and MCP keys
          </h2>
          <p className="text-sm text-muted-foreground">
            API keys are for scripts (R, Python) and other systems; MCP keys are made when you connect an AI assistant.
            Both act as you, in the studies they reach, within their scopes and what each study allows.{" "}
            <HelpButton topic="ai-assistant" className="inline-flex align-middle">
              Working with an AI assistant
            </HelpButton>
          </p>
        </div>
        <Button size="sm" onClick={() => setCreating(true)} disabled={off}>
          <Plus className="h-4 w-4" /> New API key
        </Button>
      </div>
      {secondFactorNote && (
        <div className="flex flex-col gap-1 rounded-md bg-muted/40 p-3">
          <p className="text-sm">Creating and revoking keys needs a login with a second factor.</p>
          {secondFactorNote}
        </div>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
      <KeyList client={client} keys={keys} studies={studies} off={off} onChanged={reload} onRevoke={revoke} />
      {creating && <NewKeyDialog studies={studies} onCreate={create} onClose={() => setCreating(false)} />}
    </section>
  );
}
