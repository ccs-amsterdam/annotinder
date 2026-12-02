import { z } from "zod";
import { ApiScopeSchema, KeyAudienceSchema, KeyStudiesSchema, type ApiScope } from "./account.js";

// Applications that connect through OAuth (docs/api/mcp.md "OAuth"):
// AnnoTinder is a small OAuth authorization server for its own API. A
// researcher allows a client on the consent page (`/research/connect`); the
// client then gets a key with the scopes, studies and lifetime chosen there,
// for the resource it asked for (RFC 8707): an MCP key for `/api/mcp` (AI
// assistants), an API key for `/api` (e.g. an R package).

/** The scopes a key made through OAuth can be given (never coders' personal data). */
export const OAUTH_SCOPES = [
  "studies:read",
  "studies:create",
  "studies:write",
  "studies:deploy",
  "units:read",
  "results:read",
] as const satisfies readonly ApiScope[];

/**
 * Scopes the consent page leaves unticked until the researcher chooses them:
 * creating studies. The others asked for are ticked: in a study, an MCP key
 * does at most what the study's AI policy allows (aiPolicy.ts).
 */
export const OAUTH_OPT_IN_SCOPES: readonly ApiScope[] = ["studies:create"];

/** How long a connection lasts, in days: then the researcher connects again (there are no refresh tokens). */
export const OAUTH_LIFETIMES = [30, 90] as const;

/**
 * A client as the consent page shows it. Its name is as it states it, so
 * what tells who it is: `verifiedHost`, the host of its client id (a client
 * metadata document, served from that host); null for a client that
 * registered itself (dynamic registration), which is unverified.
 */
export const OAuthClientInfoSchema = z.object({
  clientId: z.string(),
  name: z.string(),
  verifiedHost: z.string().nullable(),
  /** Where the browser goes back to afterwards (its host, to show). */
  redirectHost: z.string(),
});
export type OAuthClientInfo = z.infer<typeof OAuthClientInfoSchema>;

/**
 * `GET /oauth/requests/:id`: an authorization request waiting for consent.
 * Each load renews its time (`expires`, 10 minutes from then), so a step-up
 * login on the way doesn't make it expire.
 */
export const OAuthRequestInfoSchema = z.object({
  client: OAuthClientInfoSchema,
  /** The key it would get: an MCP key (`/api/mcp`) or an API key (`/api`). */
  audience: KeyAudienceSchema,
  /** What the client asked for (the researcher may allow less). */
  scopes: z.array(ApiScopeSchema),
  expires: z.coerce.date(),
});
export type OAuthRequestInfo = z.infer<typeof OAuthRequestInfoSchema>;

/** `POST /oauth/requests/:id/approve`: allow the client, with these scopes, in these studies (left out: all), for this long. */
export const OAuthApproveSchema = z.object({
  scopes: z.array(z.enum(OAUTH_SCOPES)).min(1),
  studies: KeyStudiesSchema.optional(),
  lifetimeDays: z.union([z.literal(30), z.literal(90)]),
});
export type OAuthApprove = z.infer<typeof OAuthApproveSchema>;

/** Where the browser goes next: back to the client (with a code, or an error). */
export const OAuthRedirectSchema = z.object({ redirectTo: z.string() });
export type OAuthRedirect = z.infer<typeof OAuthRedirectSchema>;
