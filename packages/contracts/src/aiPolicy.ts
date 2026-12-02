import { z } from "zod";
import { API_SCOPES, ApiScopeSchema, type ApiScope } from "./account.js";

// A study's AI policy (docs/security.md "Keys"): what MCP keys (AI
// applications, any use of `/api/mcp`) may do in the study. One level (no AI,
// design and manage, also deploy and pause) and, with any AI, data settings
// independent of the level and of each other: reading answers, reading unit
// data. Wherever AI actions can directly affect coders or expose data, an
// ADMIN's statement is needed (and a recent second factor): deploying, and
// each data setting. Coders' personal data is never for AI. API keys have
// their own limit (`keyScopes`).

/** The level: with "none" MCP keys don't see the study at all. */
export const AI_LEVELS = ["none", "design", "deploy"] as const;
export const AiLevelSchema = z.enum(AI_LEVELS);
export type AiLevel = z.infer<typeof AiLevelSchema>;

/** The data settings, each on its own (only with a level above "none"). */
export const AI_DATA = ["results", "units"] as const;
export const AiDataSchema = z.enum(AI_DATA);
export type AiData = z.infer<typeof AiDataSchema>;

/** A study's AI policy. */
export const AiPolicySchema = z
  .object({ level: AiLevelSchema, data: z.array(AiDataSchema) })
  .refine((p) => p.level !== "none" || p.data.length === 0, {
    message: "Reading data needs AI to be allowed in the study",
    path: ["data"],
  });
export type AiPolicy = z.infer<typeof AiPolicySchema>;

/** What each level lets MCP keys do (each includes the ones before it), and its label in the study's settings. */
export const AI_LEVEL_INFO: Record<AiLevel, { scopes: ApiScope[]; label: string }> = {
  none: { scopes: [], label: "No AI" },
  design: { scopes: ["studies:read", "studies:write"], label: "AI can design and manage" },
  deploy: { scopes: ["studies:read", "studies:write", "studies:deploy"], label: "AI can also deploy and pause" },
};

/** What each data setting lets MCP keys read, and its label. */
export const AI_DATA_INFO: Record<AiData, { scope: ApiScope; label: string }> = {
  results: { scope: "results:read", label: "AI can read answers" },
  units: { scope: "units:read", label: "AI can read unit data" },
};

/** The settings that need an ADMIN's statement (a consent), and what they confirm. */
export const AI_CONSENT_STATEMENTS = {
  deploy:
    "I understand that the AI assistant may change what coders see and are asked. I stay responsible for this study's ethics; deploys by AI are recorded in the study's history.",
  results:
    "I confirm the coders' answers in this study are suitable for an AI assistant to see, and that this is allowed. Open-text answers can quote parts of the units.",
  units: "I confirm the units' data of this study is suitable for an AI assistant to see, and that this is allowed.",
} as const;
export const AI_CONSENT_LEVELS = ["deploy", "results", "units"] as const;
export const AiConsentLevelSchema = z.enum(AI_CONSENT_LEVELS);
export type AiConsentLevel = z.infer<typeof AiConsentLevelSchema>;

/** A new study's AI policy: AI can design and manage, no data. */
export const AI_DEFAULT_POLICY: AiPolicy = { level: "design", data: [] };

/** The settings of a policy that need a consent. */
export const consentsOf = (policy: AiPolicy): AiConsentLevel[] =>
  AI_CONSENT_LEVELS.filter((c) => (c === "deploy" ? policy.level === "deploy" : policy.data.includes(c)));

/** The scopes MCP keys may use with a policy, in `API_SCOPES` order (never `coders:details`). */
export function aiScopesOf(policy: AiPolicy): ApiScope[] {
  if (policy.level === "none") return [];
  const allowed = new Set<ApiScope>([
    ...AI_LEVEL_INFO[policy.level].scopes,
    ...policy.data.map((d) => AI_DATA_INFO[d].scope),
  ]);
  return API_SCOPES.filter((s) => allowed.has(s));
}

/** The policy a study's AI scopes hold (a level counts when all its scopes are there). */
export function aiPolicyOf(scopes: readonly ApiScope[]): AiPolicy {
  const has = (needed: ApiScope[]) => needed.every((s) => scopes.includes(s));
  const level: AiLevel = has(AI_LEVEL_INFO.deploy.scopes)
    ? "deploy"
    : has(AI_LEVEL_INFO.design.scopes)
      ? "design"
      : "none";
  return { level, data: level === "none" ? [] : AI_DATA.filter((d) => scopes.includes(AI_DATA_INFO[d].scope)) };
}

/** Who allowed a setting and when (`by`: their email address; null: a deleted account). */
export const AiConsentSchema = z.object({
  level: AiConsentLevelSchema,
  at: z.coerce.date(),
  by: z.string().nullable(),
});
export type AiConsent = z.infer<typeof AiConsentSchema>;

/**
 * `GET /study/:id/key-settings` (ADMIN): what keys may do in this study.
 * API keys: their scopes, within `keyScopes`, within the user's role. MCP
 * keys: their scopes, within the AI policy (`ai`), within the role.
 */
export const StudyKeySettingsSchema = z.object({
  /** The most an API key may use here (default: every scope). */
  keyScopes: z.array(ApiScopeSchema),
  /** The AI policy. */
  ai: AiPolicySchema,
  /** The settings allowed with a statement: who and when. */
  aiConsents: z.array(AiConsentSchema),
});
export type StudyKeySettings = z.infer<typeof StudyKeySettingsSchema>;

/**
 * `PUT /study/:id/key-settings` (ADMIN, web session only); left out: kept.
 * `ai`: the whole AI policy. A setting that needs a statement and wasn't on
 * needs it in `confirmed` (the ADMIN ticked its `AI_CONSENT_STATEMENTS`, 400
 * `statement_required` otherwise), and a recent second factor (step-up).
 */
export const StudyKeySettingsWriteSchema = z.object({
  keyScopes: z.array(ApiScopeSchema).optional(),
  ai: AiPolicySchema.optional(),
  confirmed: z.array(AiConsentLevelSchema).optional(),
});
export type StudyKeySettingsWrite = z.infer<typeof StudyKeySettingsWriteSchema>;
