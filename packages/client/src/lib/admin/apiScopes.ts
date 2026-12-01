import { API_SCOPES, type ApiKeyResponse, type ApiScope } from "@annotinder/contracts";

/** What each key scope allows (contracts `API_SCOPES`), as the key dialog, the consent page and study settings say it. */
export const SCOPE_TEXT: Record<ApiScope, { label: string; description: string }> = {
  "studies:read": {
    label: "Read studies",
    description: "Studies, their overview, designs and unit fields, and counts. No unit texts, answers or coders.",
  },
  "studies:write": {
    label: "Edit studies",
    description: "Create studies, save design drafts, add units and sets. Coders only see what you deploy.",
  },
  "studies:deploy": { label: "Deploy", description: "Deploy, pause and resume studies (with the ADMIN role)." },
  "results:read": {
    label: "Read data",
    description: "Unit texts, coders (by id and pseudonym), links, answers and results.",
  },
  "coders:details": {
    label: "Coders' personal data",
    description: "With Read data: coders' names, email addresses and participant ids. Never for MCP keys.",
  },
};

/**
 * Scopes with one ticked or unticked, in their usual order, keeping the rule
 * that coders' personal data comes only with Read data.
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

/** Which kind of key: an MCP key for the AI application it was made for, or an API key (made by hand). */
export const keyClientText = (key: Pick<ApiKeyResponse, "client">) =>
  key.client ? `MCP key for ${key.client}` : "API key";

/** The studies a key reaches: "all studies", or their names (by id when unknown here). */
export function keyStudiesText(key: Pick<ApiKeyResponse, "studies">, names: ReadonlyMap<number, string>): string {
  if (!key.studies) return "all studies";
  return key.studies.map((id) => names.get(id) ?? `study ${id}`).join(", ");
}

/** Whether a key still works: not revoked, not expired. */
export const keyActive = (key: Pick<ApiKeyResponse, "revokedAt" | "expiresAt">, now = new Date()) =>
  !key.revokedAt && (!key.expiresAt || new Date(key.expiresAt) > now);
