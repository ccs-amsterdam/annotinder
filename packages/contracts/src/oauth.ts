import { z } from "zod";
import {
  API_SCOPES,
  ApiScopeSchema,
  KeyAudienceSchema,
  KeyScopesSchema,
  KeyStudiesSchema,
  type ApiScope,
  type KeyAudience,
} from "./account.js";

// Applications that connect through OAuth (docs/api/mcp.md "OAuth"):
// AnnoTinder is a small OAuth authorization server for its own API. A
// researcher allows a client on the consent page (`/research/connect`); the
// client then gets a key with the scopes, studies and lifetime chosen there,
// for the resource it asked for (RFC 8707): an MCP key for `/api/mcp` (AI
// assistants), an API key for `/api` (e.g. an R package).

/**
 * The scopes a key made through OAuth can be given, by its audience: an API
 * key every scope, coders' personal data (`coders:details`) too; an MCP key
 * never coders' personal data.
 */
export const oauthScopesFor = (audience: KeyAudience): readonly ApiScope[] =>
  audience === "mcp" ? API_SCOPES.filter((s) => s !== "coders:details") : API_SCOPES;

/** What a client that names no scopes asks for: all of its audience's but coders' personal data. */
export const oauthDefaultScopes = (audience: KeyAudience): readonly ApiScope[] =>
  oauthScopesFor(audience).filter((s) => s !== "coders:details");

/**
 * Why a key made through OAuth for this audience can't have these scopes
 * (none, unknown ones, coders' personal data for an MCP key or without
 * `results:read`), or null when it can.
 */
export function oauthScopesProblem(audience: KeyAudience, scopes: readonly string[]): string | null {
  const allowed: readonly string[] = oauthScopesFor(audience);
  if (audience === "mcp" && scopes.includes("coders:details"))
    return "An MCP key never gets coders' personal data (coders:details)";
  if (scopes.length === 0 || !scopes.every((s) => allowed.includes(s))) return `Scopes: ${allowed.join(", ")}`;
  if (scopes.includes("coders:details") && !scopes.includes("results:read"))
    return "Coders' personal data (coders:details) needs results:read too";
  return null;
}

/**
 * Scopes the consent page leaves unticked until the researcher chooses them:
 * creating studies, and coders' personal data (API keys only). The others
 * asked for are ticked: in a study, an MCP key does at most what the study's
 * AI policy allows (aiPolicy.ts).
 */
export const OAUTH_OPT_IN_SCOPES: readonly ApiScope[] = ["studies:create", "coders:details"];

/** How long a connection lasts, in days: then the researcher connects again (there are no refresh tokens). */
export const OAUTH_LIFETIMES = [30, 90] as const;

/** The logos the consent page has for known clients. */
export const KNOWN_CLIENT_ICONS = ["r", "python"] as const;
export type KnownClientIcon = (typeof KNOWN_CLIENT_ICONS)[number];

/**
 * A known client: one built into the server (the official AnnoTinder
 * packages), with a fixed client id. The consent page shows its name and
 * logo; `url`, if set, links to it.
 */
export const KnownClientSchema = z.object({
  name: z.string(),
  icon: z.enum(KNOWN_CLIENT_ICONS),
  url: z.string().nullable(),
});
export type KnownClient = z.infer<typeof KnownClientSchema>;

/**
 * A client as the consent page shows it. Its name is as it states it, so
 * what tells who it is: `known`, a client built into the server; else
 * `verifiedHost`, the host of its client id (a client metadata document,
 * served from that host); null for a client that registered itself
 * (dynamic registration), which is unverified.
 */
export const OAuthClientInfoSchema = z.object({
  clientId: z.string(),
  name: z.string(),
  known: KnownClientSchema.nullable(),
  verifiedHost: z.string().nullable(),
  /** Where the browser goes back to afterwards (its host, to show). */
  redirectHost: z.string(),
  /** Whether it goes back to this computer (http on loopback): an application running on it. */
  loopback: z.boolean(),
});
export type OAuthClientInfo = z.infer<typeof OAuthClientInfoSchema>;

/**
 * What the consent page asks first, for every client: a message, and a
 * checkbox to tick before going on. Anyone can use a known client's id, and
 * any program can register itself under any name, so the researcher
 * confirms they started it: for a known client, with its official package;
 * for another, by the name it states.
 */
export const ConsentConfirmationSchema = z.object({ message: z.string(), checkbox: z.string() });
export type ConsentConfirmation = z.infer<typeof ConsentConfirmationSchema>;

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
  /** Asked before anything else. */
  confirmation: ConsentConfirmationSchema,
  expires: z.coerce.date(),
});
export type OAuthRequestInfo = z.infer<typeof OAuthRequestInfoSchema>;

/**
 * `POST /oauth/requests/:id/approve`: allow the client, with these scopes (at
 * most those it asked for; `coders:details` only with `results:read`), in
 * these studies (left out: all), for this long. `confirmed`: the researcher
 * ticked the request's `confirmation`; required (else 400
 * `confirmation_required`).
 */
export const OAuthApproveSchema = z.object({
  scopes: KeyScopesSchema,
  studies: KeyStudiesSchema.optional(),
  lifetimeDays: z.union([z.literal(30), z.literal(90)]),
  confirmed: z.literal(true).optional(),
});
export type OAuthApprove = z.infer<typeof OAuthApproveSchema>;

/** Where the browser goes next: back to the client (with a code, or an error). */
export const OAuthRedirectSchema = z.object({ redirectTo: z.string() });
export type OAuthRedirect = z.infer<typeof OAuthRedirectSchema>;
