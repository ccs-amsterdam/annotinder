import { HelpButton } from "../../../help/HelpButton";
import { useState } from "react";
import {
  AI_CONSENT_STATEMENTS,
  AI_DATA,
  AI_DATA_INFO,
  AI_LEVELS,
  AI_LEVEL_INFO,
  STUDY_KEY_SCOPES,
  consentsOf,
  type AiConsentSetting,
  type AiPolicy,
  type StudyKeySettings,
  type StudyKeySettingsWrite,
} from "@annotinder/contracts";
import { Button } from "@/components/ui/button";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useStudyKeySettingsMutation, useStudyKeySettingsQuery, useStudyKeysQuery } from "../../../admin/queries";
import { SCOPE_TEXT, expiryText, keyClientText } from "../../../admin/apiScopes";
import { ScopeChecks } from "../account/KeyFields";
import { KeyUsage } from "../account/KeyUsage";

/**
 * The study's "API and MCP keys" settings (ADMIN only, docs/security.md
 * "Keys"): what API keys may do here at most, the AI policy for MCP keys
 * (AI assistants), and the keys that reach the study.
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
        legend="In this study, API keys (scripts) may at most"
        options={STUDY_KEY_SCOPES}
        value={settings.keyScopes}
        onChange={(keyScopes) => save.mutate({ keyScopes })}
      />
      <p className="-mt-2 text-xs text-muted-foreground">
        Allowing more needs a recent login (you are asked to sign in again).
      </p>
      <AiPolicyCard settings={settings} pending={save.isPending} onSave={(body) => save.mutate(body)} />
      {save.isError && <p className="text-sm text-destructive">{save.error.message}</p>}
      <StudyKeys client={client} />
    </div>
  );
}

const CONSENT_LABELS: Record<AiConsentSetting, string> = {
  deploy: AI_LEVEL_INFO.deploy.label,
  results: AI_DATA_INFO.results.label,
  units: AI_DATA_INFO.units.label,
};

/**
 * The AI policy (contracts aiPolicy.ts): one level, and with any AI the data
 * settings, each on its own. A choice that lets AI deploy or read data first
 * shows its statement to confirm (the server then asks for a recent second
 * factor, ResearcherGate); turning things off saves at once. Who allowed
 * what, and when, is shown.
 */
function AiPolicyCard({
  settings,
  pending,
  onSave,
}: {
  settings: StudyKeySettings;
  pending: boolean;
  onSave: (body: StudyKeySettingsWrite) => void;
}) {
  // A choice waiting for its statements to be confirmed
  const [wanted, setWanted] = useState<AiPolicy | null>(null);
  const [ticked, setTicked] = useState<AiConsentSetting[]>([]);
  const shown = wanted ?? settings.ai;
  const given = consentsOf(settings.ai);
  const toConfirm = wanted ? consentsOf(wanted).filter((c) => !given.includes(c)) : [];

  function choose(next: AiPolicy) {
    const policy: AiPolicy = next.level === "none" ? { level: "none", data: [] } : next;
    if (consentsOf(policy).some((c) => !given.includes(c))) {
      setWanted(policy);
      setTicked([]);
    } else {
      setWanted(null);
      onSave({ ai: policy });
    }
  }

  const allowedBy = (setting: AiConsentSetting) => {
    const consent = settings.aiConsents.find((c) => c.setting === setting);
    return consent && given.includes(setting) ? (
      <span className="block text-muted-foreground">
        Allowed by {consent.by ?? "a deleted account"} on {new Date(consent.at).toLocaleDateString()}
      </span>
    ) : null;
  };

  return (
    <section className="flex flex-col gap-2 text-xs">
      <h3 className="flex items-center gap-1.5 text-sm font-medium">
        AI assistants (MCP keys)
        <HelpButton topic="ai-assistant#what-it-may-do-in-a-study" label="Help: AI assistants">
          On top of its key, an AI assistant may do in this study only what its AI policy allows: nothing, design and
          manage, also deploy, or also read answers or unit data.
        </HelpButton>
        <HelpButton label="About AI in this study">
          <p>
            What AI assistants connected by your team may do here, whatever their keys allow. What they read goes to
            their AI provider. Deploying and reading data each need an admin&apos;s statement and a recent login.
          </p>
        </HelpButton>
      </h3>
      <fieldset className="flex flex-col gap-1" disabled={pending}>
        <legend className="sr-only">What AI may do</legend>
        {AI_LEVELS.map((level) => (
          <label key={level} className="flex items-start gap-2">
            <input
              type="radio"
              name="ai-level"
              className="mt-0.5"
              checked={shown.level === level}
              onChange={() => choose({ ...shown, level })}
            />
            <span>
              {AI_LEVEL_INFO[level].label}
              {level === "deploy" && allowedBy("deploy")}
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset
        className="flex flex-col gap-1 border-t border-border pt-2"
        disabled={pending || shown.level === "none"}
      >
        <legend className="sr-only">The study&apos;s data</legend>
        {AI_DATA.map((data) => (
          <label key={data} className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-0.5"
              disabled={pending || shown.level === "none"}
              checked={shown.data.includes(data)}
              onChange={(e) =>
                choose({
                  ...shown,
                  data: AI_DATA.filter((d) => (d === data ? e.target.checked : shown.data.includes(d))),
                })
              }
            />
            <span>
              {AI_DATA_INFO[data].label}
              {allowedBy(data)}
            </span>
          </label>
        ))}
        <label className="flex items-start gap-2 text-muted-foreground">
          <input type="checkbox" className="mt-0.5" checked={false} disabled readOnly />
          <span>Coders&apos; personal data: not available for AI</span>
        </label>
      </fieldset>
      {wanted && (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/40 p-2.5">
          {toConfirm.map((setting) => (
            <label key={setting} className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-0.5"
                aria-label={`I confirm: ${CONSENT_LABELS[setting]}`}
                checked={ticked.includes(setting)}
                onChange={(e) =>
                  setTicked((t) => (e.target.checked ? [...t, setting] : t.filter((x) => x !== setting)))
                }
              />
              <span>{AI_CONSENT_STATEMENTS[setting]}</span>
            </label>
          ))}
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={pending || toConfirm.some((c) => !ticked.includes(c))}
              onClick={() => {
                onSave({ ai: wanted, confirmed: toConfirm });
                setWanted(null);
              }}
            >
              Allow
            </Button>
            <Button size="sm" variant="outline" onClick={() => setWanted(null)}>
              Cancel
            </Button>
          </div>
        </div>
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
        <HelpButton label="About keys">
          <p>
            Scripts (R, Python) use API keys, AI assistants MCP keys. A key acts as its owner, in the studies it
            reaches, within its scopes and what this study allows. Its owner revokes it in their account menu (API
            keys); removing them from the study also takes its access here.
          </p>
        </HelpButton>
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
