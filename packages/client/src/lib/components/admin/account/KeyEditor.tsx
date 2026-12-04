import { useState } from "react";
import { API_SCOPES, type ApiKeyResponse, type ApiScope } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { Button } from "@/components/ui/button";
import { ScopeChecks, StudyPicker, type StudyChoice } from "./KeyFields";

/**
 * Changes a key's scopes and studies. An API key may get more (with a
 * recent second factor, which the API asks for) or less; a key made
 * through OAuth only less: more needs connecting its client again. `onDone(true)`:
 * saved.
 */
export function KeyEditor({
  client,
  apiKey,
  studies,
  onDone,
}: {
  client: ResearcherApi;
  apiKey: ApiKeyResponse;
  studies: readonly StudyChoice[];
  onDone: (saved: boolean) => void;
}) {
  const mcp = apiKey.client !== null;
  const [scopes, setScopes] = useState<ApiScope[]>(apiKey.scopes);
  const [chosen, setChosen] = useState<number[] | null>(apiKey.studies);
  const [error, setError] = useState<string | null>(null);
  // An MCP key limited to studies keeps to (some of) them
  const offered = mcp && apiKey.studies ? studies.filter((s) => apiKey.studies!.includes(s.id)) : studies;
  // Only studies the user still has a role in; none left would mean every study
  const picked = chosen && chosen.filter((id) => offered.some((s) => s.id === id));

  async function save() {
    setError(null);
    try {
      await client.editApiKey(apiKey.id, { scopes, studies: picked });
      onDone(true);
    } catch (err) {
      setError(String(err));
    }
  }

  return (
    <div className="mt-2 flex flex-col gap-2 rounded-md border border-border p-3">
      {mcp && (
        <p className="text-muted-foreground">
          A key made through OAuth can only lose scopes and studies: for more, connect {apiKey.client} again.
        </p>
      )}
      <ScopeChecks options={mcp ? apiKey.scopes : API_SCOPES} value={scopes} onChange={setScopes} />
      <StudyPicker studies={offered} value={chosen} onChange={setChosen} allowAll={!mcp || apiKey.studies === null} />
      {error && <p className="text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => onDone(false)}>
          Cancel
        </Button>
        <Button size="sm" disabled={scopes.length === 0 || picked?.length === 0} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </div>
  );
}
