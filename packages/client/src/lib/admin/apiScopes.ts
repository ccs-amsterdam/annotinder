import { API_SCOPES, type ApiKeyResponse, type ApiScope } from "@annotinder/contracts";

/** What each key scope allows (contracts `API_SCOPES`), as the key dialog, the consent page and study settings say it. */
export const SCOPE_TEXT: Record<ApiScope, { label: string; description: string }> = {
  "studies:read": {
    label: "Read studies",
    description:
      "Studies, their overview, designs and unit fields, coders by id and pseudonym, and how coding goes: progress, agreement, counts of answers per option. No unit texts or answers.",
  },
  "studies:create": {
    label: "Create studies",
    description:
      "New studies (also from examples and imports), which you own. A key limited to some studies reaches the ones it creates.",
  },
  "studies:write": {
    label: "Edit studies",
    description: "Save design drafts, add units and sets, change settings. Coders only see what you deploy.",
  },
  "studies:deploy": { label: "Deploy", description: "Deploy, pause and resume studies (with the ADMIN role)." },
  "units:read": {
    label: "Read unit data",
    description: "The units' texts and fields, wherever they appear (also previews, and in the results download).",
  },
  "results:read": {
    label: "Read answers",
    description:
      "The answers themselves (open text too), links and the results download (its unit data only with Read unit data).",
  },
  "coders:details": {
    label: "Coders' personal data",
    description: "With Read answers: coders' names, email addresses and participant ids. Never for MCP keys.",
  },
};

/**
 * Scopes with one ticked or unticked, in their usual order, keeping the rule
 * that coders' personal data comes only with Read answers.
 */
export function toggleScope(scopes: readonly ApiScope[], scope: ApiScope, on: boolean): ApiScope[] {
  const next = new Set(scopes);
  if (on) next.add(scope);
  else next.delete(scope);
  if (on && scope === "coders:details") next.add("results:read");
  if (!on && scope === "results:read") next.delete("coders:details");
  return API_SCOPES.filter((s) => next.has(s));
}

/** A key's expiry for a list: "expires 3 Dec 2026", "expired …", or "no expiry". */
export function expiryText(key: Pick<ApiKeyResponse, "expiresAt">, now = new Date()): string {
  if (!key.expiresAt) return "no expiry";
  const at = new Date(key.expiresAt);
  return `${at < now ? "expired" : "expires"} ${at.toLocaleDateString()}`;
}

/** Which kind of key: an MCP key (for an AI assistant), or an API key, with the application it was made for. */
export const keyClientText = (key: Pick<ApiKeyResponse, "audience" | "client">) =>
  `${key.audience === "mcp" ? "MCP key" : "API key"}${key.client ? ` for ${key.client}` : ""}`;

/** The studies a key reaches: "all studies", or their names (by id when unknown here). */
export function keyStudiesText(key: Pick<ApiKeyResponse, "studies">, names: ReadonlyMap<number, string>): string {
  if (!key.studies) return "all studies";
  return key.studies.map((id) => names.get(id) ?? `study ${id}`).join(", ");
}

/** Whether a key still works: not revoked, not expired. */
export const keyActive = (key: Pick<ApiKeyResponse, "revokedAt" | "expiresAt">, now = new Date()) =>
  !key.revokedAt && (!key.expiresAt || new Date(key.expiresAt) > now);
