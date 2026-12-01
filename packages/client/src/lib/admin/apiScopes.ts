import type { ApiKeyResponse, ApiScope } from "@annotinder/contracts";

/** What each API key scope allows (contracts `API_SCOPES`), as the key dialog and the consent page say it. */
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
    description: "With Read data: coders' names, email addresses and participant ids. Never for AI assistants.",
  },
};

/** A key's expiry for a list: "expires 3 Dec 2026", "expired …", or "no expiry". */
export function expiryText(key: Pick<ApiKeyResponse, "expiresAt">, now = new Date()): string {
  if (!key.expiresAt) return "no expiry";
  const at = new Date(key.expiresAt);
  return `${at < now ? "expired" : "expires"} ${at.toLocaleDateString()}`;
}

/** Who a key is for: the assistant it was made for, or "made by hand". */
export const keyClientText = (key: Pick<ApiKeyResponse, "client">) =>
  key.client ? `${key.client}, via OAuth` : "made by hand";
