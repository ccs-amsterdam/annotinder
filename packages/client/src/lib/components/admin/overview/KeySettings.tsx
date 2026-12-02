import { useState } from "react";
import { AI_RESULTS_STATEMENT, API_SCOPES, type StudyKeySettings } from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import { InfoTip } from "@/components/ui/info-tip";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useStudyKeySettingsMutation, useStudyKeySettingsQuery, useStudyKeysQuery } from "../../../admin/queries";
import { SCOPE_TEXT, expiryText, keyClientText } from "../../../admin/apiScopes";
import { ScopeChecks } from "../account/KeyFields";
import { KeyUsage } from "../account/KeyUsage";

/**
 * The study's "API and MCP keys" settings (ADMIN only, docs/security.md
 * "Keys"): what keys may do here at most, whether MCP keys (AI
 * applications) may read the study's data, and the keys that reach it.
 */
export function KeySettings({ client }: { client: ResearcherApi }) {
  const settingsQuery = useStudyKeySettingsQuery(client);
  const save = useStudyKeySettingsMutation(client);
  if (settingsQuery.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!settingsQuery.data)
    return <p className="text-sm text-muted-foreground">Only admins of this study can see and change this.</p>;
  const settings = settingsQuery.data;
  return (
    <div className="flex max-w-xl flex-col gap-4">
      <ScopeChecks
        legend="In this study, keys may at most"
        options={API_SCOPES}
        value={settings.keyScopes}
        onChange={(keyScopes) => save.mutate({ keyScopes })}
      />
      <AiAccess settings={settings} pending={save.isPending} onChange={(body) => save.mutate(body)} />
      {save.isError && <p className="text-sm text-destructive">{save.error.message}</p>}
      <StudyKeys client={client} />
    </div>
  );
}

/**
 * Whether MCP keys may read the study's data (`results:read`): allowed by
 * ticking the statement, shown with who allowed it and when.
 */
function AiAccess({
  settings,
  pending,
  onChange,
}: {
  settings: StudyKeySettings;
  pending: boolean;
  onChange: (body: { aiResults: boolean; confirmed?: true }) => void;
}) {
  const [confirmed, setConfirmed] = useState(false);
  const { aiResults } = settings;
  return (
    <section className="flex flex-col gap-1.5 text-xs">
      <h3 className="text-sm font-medium">AI access to the data</h3>
      {aiResults ? (
        <div className="flex items-center justify-between gap-2">
          <span>
            MCP keys with Read data may read this study&apos;s data: allowed by {aiResults.by ?? "a deleted account"} on{" "}
            {new Date(aiResults.at).toLocaleDateString()}.
          </span>
          <Button variant="outline" size="sm" disabled={pending} onClick={() => onChange({ aiResults: false })}>
            Turn off
          </Button>
        </div>
      ) : (
        <>
          <p className="text-muted-foreground">
            Off: AI applications can't read units, answers or coders here, whatever their key allows. What they read
            goes to their AI provider.
          </p>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            <span>{AI_RESULTS_STATEMENT}</span>
          </label>
          <div>
            <Button
              size="sm"
              disabled={pending || !confirmed}
              onClick={() => onChange({ aiResults: true, confirmed: true })}
            >
              Allow AI access
            </Button>
          </div>
        </>
      )}
    </section>
  );
}

/**
 * The keys that reach the study: each user's API keys and MCP keys act in
 * the studies they reach. Revoked by their owners (account menu, API keys),
 * or by removing the user from the study.
 */
function StudyKeys({ client }: { client: ResearcherApi }) {
  const keysQuery = useStudyKeysQuery(client);
  const studyKeys = keysQuery.data ?? [];
  if (keysQuery.isLoading || keysQuery.isError) return null;
  return (
    <section className="flex flex-col gap-1.5">
      <h3 className="flex items-center gap-1.5 text-sm font-medium">
        Keys with access
        <InfoTip label="About keys">
          <p>
            Scripts (R, Python) use API keys, AI applications MCP keys. A key acts as its owner, in the studies it
            reaches, within its scopes and what this study allows. Its owner revokes it in their account menu (API
            keys); removing them from the study also takes its access here.
          </p>
        </InfoTip>
      </h3>
      {studyKeys.length === 0 ? (
        <p className="text-xs text-muted-foreground">None: no active key reaches this study.</p>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border text-xs">
          {studyKeys.map((k) => (
            <li key={k.id} className="px-3 py-2">
              <span className="font-medium">{k.label}</span> <span className="text-muted-foreground">of {k.email}</span>
              <span className="block text-muted-foreground">
                {k.scopes.map((s) => SCOPE_TEXT[s].label).join(", ")} · {keyClientText(k)} · {expiryText(k)} · last used{" "}
                {k.lastUsed ? new Date(k.lastUsed).toLocaleDateString() : "never"}
              </span>
              <KeyUsage usage={k.usage} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
