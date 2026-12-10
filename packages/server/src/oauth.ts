import { createHash, randomBytes } from "node:crypto";
import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import {
  KEY_AUDIENCES,
  OAuthApproveSchema,
  oauthDefaultScopes,
  oauthScopesFor,
  oauthScopesProblem,
  type ApiKeyCreated,
  type ConsentConfirmation,
  type KeyAudience,
  type OAuthRedirect,
  type OAuthRequestInfo,
} from "@annotinder/contracts";
import type { Env, Server } from "./context.js";
import { oauthClients, oauthRequests } from "./db/schema/index.js";
import { checkKeyStudies, checkSensitive, requireResearcher } from "./researcher/auth.js";
import { createApiKey, revokeApiKeyById } from "./shared/accounts.js";
import { randomToken, sha256Hex } from "./shared/crypto.js";
import { HttpError } from "./shared/http.js";
import { parseJson } from "./shared/request.js";
import { securityLog } from "./shared/securityLog.js";
import { recordedAddress } from "./shared/clientAddress.js";
import {
  KNOWN_CLIENT_REDIRECTS,
  knownClient,
  knownClientConfirmation,
  knownClientInfo,
  type KnownClientConfig,
} from "./knownClients.js";

// Applications that connect through OAuth (docs/api/mcp.md). AnnoTinder is a
// small OAuth 2.1 authorization server for its own two resources, following
// the MCP authorization spec, that hands out keys:
//
// - Resources (RFC 8707): the MCP endpoint `<base>/api/mcp`, for MCP keys
//   (AI assistants), and the researcher API `<base>/api`, for API keys (e.g.
//   an R package). The authorization request must name one (`resource`,
//   else `invalid_target`): it decides the key's audience.
// - Discovery: `/.well-known/oauth-protected-resource/api/mcp` and
//   `.../api` (RFC 9728) name this server as their authorization server;
//   `/.well-known/oauth-authorization-server` (RFC 8414) its endpoints.
// - Clients: a known client (knownClients.ts: the official packages, with
//   fixed ids, for API keys, loopback redirects only), a client ID metadata
//   document (the `client_id` is an https URL we fetch), or dynamic client
//   registration (RFC 7591, `/api/oauth/register`).
//   All clients are public: PKCE (S256) is required, no client secrets.
// - `/api/oauth/authorize` checks the request and sends the browser to the
//   consent page (`/research/connect`): the researcher logs in as usual and
//   allows the client, with scopes, studies and a lifetime (a sensitive action, like
//   making a key by hand: a recent second factor, step-up). The browser then
//   goes back to the client with a code. The request waits 10 minutes, renewed
//   each time the consent page loads it (after a step-up login, say).
//   Every client is first confirmed: the page asks the researcher to tick
//   that they started this themselves (`confirmationFor`), and allowing
//   without `confirmed` is refused.
// - `/api/oauth/token`: the code (with the PKCE verifier) for a new key,
//   returned as the access token with its `expires_in`. No refresh tokens:
//   when the key expires, the researcher connects again. A code works once;
//   one coming back revokes the key made from it.
// The key is like any other (shared/accounts.ts), with the resource's audience: it shows in the
// researcher's key list, where revoking it ends the connection.

const CODE_TTL_S = 5 * 60;
const REQUEST_TTL_S = 10 * 60;
/** How long a fetched client metadata document is trusted. */
const METADATA_TTL_MS = 60 * 60 * 1000;
const METADATA_MAX_BYTES = 64 * 1024;
const CODE_PREFIX = "atc_";
/** A PKCE code verifier (RFC 7636 §4.1). */
const PKCE_VERIFIER = /^[\w.~-]{43,128}$/;

/** Where browsers and clients reach this server: the configured public URL, else the request's origin. */
export function baseUrl(server: Server, c: Context): string {
  return server.login?.publicUrl ?? new URL(c.req.url).origin;
}

/** The resources keys from here are for (RFC 8707), by their audience: the researcher API and the MCP endpoint. */
const RESOURCE_PATHS: Record<KeyAudience, string> = { api: "/api", mcp: "/api/mcp" };

export const resourceUrl = (base: string, audience: KeyAudience) => base + RESOURCE_PATHS[audience];

/** The audience of a key for this resource; null: not one of this server's. */
const audienceOf = (base: string, resource: string | undefined): KeyAudience | null =>
  KEY_AUDIENCES.find((audience) => resource === resourceUrl(base, audience)) ?? null;

/** A resource's protected resource metadata URL (RFC 9728, with the resource's path). */
export const resourceMetadataUrl = (base: string, audience: KeyAudience) =>
  `${base}/.well-known/oauth-protected-resource${RESOURCE_PATHS[audience]}`;

// ---- clients -----------------------------------------------------------------

type ClientRow = typeof oauthClients.$inferSelect;

const BAD_SCHEMES = new Set(["javascript:", "data:", "file:", "vbscript:", "blob:", "about:"]);
const isLoopback = (url: URL) => ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
/** An http redirect to this computer: the client runs on it (RFC 8252 §7.3). */
const isLoopbackRedirect = (url: URL) => url.protocol === "http:" && isLoopback(url);

/**
 * Whether a redirect URI may be registered: https, http on this machine
 * (loopback, for clients on the user's own computer), or an app's own
 * scheme (e.g. `cursor://...`); never a fragment.
 */
export function validRedirectUri(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length > 2000) return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.hash) return false;
  if (url.protocol === "https:") return true;
  if (url.protocol === "http:") return isLoopback(url);
  return !BAD_SCHEMES.has(url.protocol);
}

/** Whether a redirect URI matches a registered one: exactly, except a loopback one's port (RFC 8252 §7.3). */
function redirectMatches(registered: string[], given: string): boolean {
  if (registered.includes(given)) return true;
  let url: URL;
  try {
    url = new URL(given);
  } catch {
    return false;
  }
  if (!isLoopbackRedirect(url)) return false;
  return registered.some((r) => {
    try {
      const reg = new URL(r);
      return (
        reg.protocol === "http:" &&
        reg.hostname === url.hostname &&
        reg.pathname === url.pathname &&
        reg.search === url.search
      );
    } catch {
      return false;
    }
  });
}

/** Reads a client metadata document (the `client_id` URL): its name, home page and redirect URIs. */
async function fetchClientMetadata(
  server: Server,
  clientId: string,
): Promise<Pick<ClientRow, "clientId" | "name" | "uri" | "redirectUris"> | null> {
  let res: Response;
  try {
    // Public addresses only (shared/publicFetch.ts `fetchPublic`, unless tests replace it)
    res = await server.fetchClientMetadata(clientId);
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const text = await res.text();
  if (text.length > METADATA_MAX_BYTES) return null;
  let doc: Record<string, unknown>;
  try {
    doc = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (doc.client_id !== clientId) return null;
  const redirectUris = Array.isArray(doc.redirect_uris) ? doc.redirect_uris : [];
  if (redirectUris.length === 0 || redirectUris.length > 20 || !redirectUris.every(validRedirectUri)) return null;
  return {
    clientId,
    name: clientName(doc.client_name) ?? new URL(clientId).host,
    uri: clientUri(doc.client_uri),
    redirectUris,
  };
}

/** A client's name as it states it, trimmed; null if it states none. */
const clientName = (raw: unknown) => (typeof raw === "string" && raw.trim() ? raw.trim().slice(0, 200) : null);
/** A client's home page: https only. */
const clientUri = (raw: unknown) => (typeof raw === "string" && raw.startsWith("https://") ? raw.slice(0, 500) : null);

/** A client metadata document URL: https, with a path. */
const isMetadataClientId = (clientId: string) => {
  try {
    const url = new URL(clientId);
    return url.protocol === "https:" && url.pathname !== "/" && !url.hash && !url.username && !url.password;
  } catch {
    return false;
  }
};

/**
 * A known client's row, as its config says (api_keys and oauth_requests
 * refer to it). Saved as `registered`; the hourly sweep never deletes it.
 */
async function saveKnownClient(server: Server, known: KnownClientConfig): Promise<ClientRow> {
  const values = { name: known.name, uri: known.url ?? null, redirectUris: KNOWN_CLIENT_REDIRECTS };
  const [saved] = await server.db
    .insert(oauthClients)
    .values({ clientId: known.id, kind: "registered", ...values })
    .onConflictDoUpdate({ target: oauthClients.clientId, set: values })
    .returning();
  return saved!;
}

/** The client with this id: a known one, registered here, or its metadata document (fetched, and again after an hour). */
async function findClient(server: Server, clientId: string): Promise<ClientRow | null> {
  const known = knownClient(clientId);
  if (known) return saveKnownClient(server, known);
  const { db } = server;
  const [row] = await db.select().from(oauthClients).where(eq(oauthClients.clientId, clientId));
  if (row?.kind === "registered") return row;
  if (!isMetadataClientId(clientId)) return null;
  if (row?.fetchedAt && Date.now() - row.fetchedAt.getTime() < METADATA_TTL_MS) return row;
  const doc = await fetchClientMetadata(server, clientId);
  if (!doc) return row?.fetchedAt ? row : null;
  const [saved] = await db
    .insert(oauthClients)
    .values({ ...doc, kind: "metadata", fetchedAt: sql`now()` })
    .onConflictDoUpdate({
      target: oauthClients.clientId,
      set: { name: doc.name, uri: doc.uri, redirectUris: doc.redirectUris, fetchedAt: sql`now()` },
    })
    .returning();
  return saved!;
}

/**
 * What the consent page asks first, for every client: a known one, that the
 * researcher uses its official package; another by the name it states.
 */
function confirmationFor(
  client: Pick<ClientRow, "clientId" | "name" | "kind">,
  audience: KeyAudience,
  redirect: URL,
): ConsentConfirmation {
  const known = knownClient(client.clientId);
  if (known) return knownClientConfirmation(known);
  const name = `"${client.name.trim() || client.clientId}"`;
  // A metadata document's host vouches for it; a name a client registered with is its own say
  const called =
    client.kind === "metadata"
      ? `${name}, published by ${new URL(client.clientId).host}`
      : `${name} (a name it gave itself; not verified)`;
  const key = audience === "mcp" ? "an MCP key (for an AI assistant)" : "an API key";
  const goesTo = isLoopbackRedirect(redirect) ? "your own computer" : `"${redirect.host || redirect.href}"`;
  return {
    message: `You are trying to connect to AnnoTinder using a new client, called ${called}. It asks for ${key}, which will be sent to ${goesTo}. You should only continue if you yourself initiated this.`,
    checkbox: "I started this connection myself",
  };
}

// ---- helpers -----------------------------------------------------------------

/** An OAuth error response (RFC 6749 §5.2). */
const oauthError = (c: Context, error: string, description: string, status: 400 | 401 = 400) => {
  c.header("cache-control", "no-store");
  return c.json({ error, error_description: description }, status);
};

/** A request body as fields: form-encoded (the standard), or JSON. */
async function formFields(c: Context): Promise<Record<string, string>> {
  const type = c.req.header("content-type") ?? "";
  const body: Record<string, unknown> = type.includes("application/json")
    ? ((await c.req.json().catch(() => ({}))) as Record<string, unknown>)
    : await c.req.parseBody().catch(() => ({}));
  return Object.fromEntries(Object.entries(body).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
}

/** `redirect_uri` with these query parameters added. */
function withParams(redirectUri: string, params: Record<string, string | null | undefined>): string {
  const url = new URL(redirectUri);
  for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
  return url.href;
}

/** The S256 PKCE challenge of a verifier. */
const challengeOf = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

/** What exchanging a code gives: a new key, or why not. */
type TokenResult =
  { error: string; code?: "invalid_target" } | { key: ApiKeyCreated; lifetimeS: number; userId: number };

const EXPIRED = {
  error: "This request has expired: start connecting again from the assistant",
  code: "request_expired",
};

// ---- routes ------------------------------------------------------------------

/** Discovery documents, at the origin's root (outside /api). */
export function oauthDiscovery(server: Server): Hono<Env> {
  const app = new Hono<Env>();
  app.use("/.well-known/*", cors());
  const resourceMetadata = (audience: KeyAudience) => (c: Context) => {
    const base = baseUrl(server, c);
    return c.json({
      resource: resourceUrl(base, audience),
      authorization_servers: [base],
      scopes_supported: oauthScopesFor(audience),
      bearer_methods_supported: ["header"],
      resource_name: audience === "mcp" ? "AnnoTinder (MCP)" : "AnnoTinder API",
      resource_documentation: `${base}/research`,
    });
  };
  app.get("/.well-known/oauth-protected-resource/api/mcp", resourceMetadata("mcp"));
  app.get("/.well-known/oauth-protected-resource/api", resourceMetadata("api"));
  // MCP clients that look at the origin's root (before RFC 9728's path form) mean the MCP endpoint
  app.get("/.well-known/oauth-protected-resource", resourceMetadata("mcp"));
  const serverMetadata = (c: Context) => {
    const base = baseUrl(server, c);
    return c.json({
      issuer: base,
      authorization_endpoint: `${base}/api/oauth/authorize`,
      token_endpoint: `${base}/api/oauth/token`,
      registration_endpoint: `${base}/api/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      // Of both resources: coders' personal data only for the API
      scopes_supported: [...new Set(KEY_AUDIENCES.flatMap(oauthScopesFor))],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    });
  };
  app.get("/.well-known/oauth-authorization-server", serverMetadata);
  // The MCP authorization spec has clients try OpenID Connect discovery too, so they find it here
  app.get("/.well-known/openid-configuration", serverMetadata);
  return app;
}

/** The OAuth endpoints and the consent page's API (under /api). */
export function oauth(server: Server): Hono<Env> {
  const app = new Hono<Env>();
  // Clients call these from their own origins (no cookies)
  for (const path of ["/oauth/register", "/oauth/token"]) app.use(path, cors({ exposeHeaders: ["WWW-Authenticate"] }));
  app.post("/oauth/register", (c) => registerClient(server, c));
  app.get("/oauth/authorize", (c) => authorize(server, c));
  app.get("/oauth/requests/:id", requireResearcher(server), (c) => showRequest(server, c));
  app.post("/oauth/requests/:id/approve", requireResearcher(server), (c) => approveRequest(server, c));
  app.post("/oauth/requests/:id/deny", requireResearcher(server), (c) => denyRequest(server, c));
  app.post("/oauth/token", (c) => token(server, c));
  return app;
}

/** Dynamic client registration (RFC 7591): public clients only. */
async function registerClient(server: Server, c: Context<Env>) {
  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return oauthError(c, "invalid_client_metadata", "Expected a JSON body");
  const redirectUris = Array.isArray(body.redirect_uris) ? body.redirect_uris : [];
  if (redirectUris.length === 0 || redirectUris.length > 20 || !redirectUris.every(validRedirectUri))
    return oauthError(
      c,
      "invalid_redirect_uri",
      "redirect_uris: https, http on localhost, or an app's own scheme; no fragments",
    );
  if (body.token_endpoint_auth_method !== undefined && body.token_endpoint_auth_method !== "none")
    return oauthError(c, "invalid_client_metadata", "Only public clients (token_endpoint_auth_method none), with PKCE");
  const clientId = `atclient_${randomBytes(16).toString("base64url")}`;
  // Without a name of its own, the client is shown by its id
  const name = clientName(body.client_name) ?? clientId;
  const uri = clientUri(body.client_uri);
  await server.db.insert(oauthClients).values({ clientId, kind: "registered", name, uri, redirectUris });
  c.header("cache-control", "no-store");
  return c.json(
    {
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name,
      ...(uri ? { client_uri: uri } : {}),
      redirect_uris: redirectUris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code"],
      response_types: ["code"],
    },
    201,
  );
}

/** The authorization request: checked, kept, and the browser goes to the consent page. */
async function authorize(server: Server, c: Context<Env>) {
  const q = c.req.query();
  const client = q.client_id ? await findClient(server, q.client_id) : null;
  // Without a known client and an exact redirect URI, nothing may be sent back (no open redirects)
  if (!client)
    return c.text(
      "Unknown client: its client_id is not registered here, and no metadata document could be read from it.",
      400,
    );
  if (!q.redirect_uri || !redirectMatches(client.redirectUris, q.redirect_uri))
    return c.text("This redirect_uri is not registered for the client.", 400);
  const base = baseUrl(server, c);
  // Errors go back to AnnoTinder's own packages only: anyone can register a client, and redirecting to its
  // address before anyone consented would make this server a redirector to any site (RFC 9700 §4.11.2)
  const back = (error: string, description: string) =>
    knownClient(client.clientId)
      ? c.redirect(withParams(q.redirect_uri!, { error, error_description: description, state: q.state, iss: base }))
      : c.text(`${error}: ${description}`, 400);
  if (q.response_type !== "code") return back("unsupported_response_type", "Only response_type=code");
  if (!q.code_challenge || q.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(q.code_challenge))
    return back("invalid_request", "PKCE is required: code_challenge with code_challenge_method=S256");
  // The resource decides where the key works (RFC 8707; required, as in the MCP spec)
  const audience = audienceOf(base, q.resource);
  if (!audience)
    return back(
      "invalid_target",
      `resource: ${resourceUrl(base, "mcp")} (the MCP endpoint) or ${resourceUrl(base, "api")} (the API)`,
    );
  // The official packages get API keys only
  if (knownClient(client.clientId) && audience !== "api")
    return back("invalid_target", `${client.name} gets API keys only: resource ${resourceUrl(base, "api")}`);
  // Coders' personal data only when asked for, and only for the API
  const requested = q.scope?.split(" ").filter(Boolean) ?? oauthDefaultScopes(audience);
  const problem = oauthScopesProblem(audience, requested);
  if (problem) return back("invalid_scope", problem);
  const id = await saveRequest(server, {
    clientId: client.clientId,
    redirectUri: q.redirect_uri,
    codeChallenge: q.code_challenge,
    scopes: oauthScopesFor(audience).filter((s) => requested.includes(s)),
    state: q.state ?? null,
    resource: resourceUrl(base, audience),
  });
  return c.redirect(`/research/connect?request=${encodeURIComponent(id)}`);
}

type NewRequest = Pick<
  typeof oauthRequests.$inferInsert,
  "clientId" | "redirectUri" | "codeChallenge" | "scopes" | "state" | "resource"
>;

/** Keeps an authorization request for the consent page; its id. */
async function saveRequest(server: Server, request: NewRequest): Promise<string> {
  const { db } = server;
  const id = randomToken();
  await db.insert(oauthRequests).values({
    id,
    ...request,
    expires: sql`now() + make_interval(secs => ${REQUEST_TTL_S})`,
  });
  // Requests that were never answered, and codes long used or expired
  await db.delete(oauthRequests).where(lt(oauthRequests.expires, sql`now() - interval '1 day'`));
  return id;
}

/** A request waiting for consent (not yet answered, not expired), with its client. */
async function pendingRequest(server: Server, id: string) {
  const [row] = await server.db
    .select({ request: oauthRequests, client: oauthClients })
    .from(oauthRequests)
    .innerJoin(oauthClients, eq(oauthClients.clientId, oauthRequests.clientId))
    .where(and(eq(oauthRequests.id, id), isNull(oauthRequests.userId), gt(oauthRequests.expires, sql`now()`)));
  return row ?? null;
}

/** The audience of a kept request's key (its resource was checked to be one of this server's when it was made). */
function requestAudience(base: string, resource: string): KeyAudience {
  const audience = audienceOf(base, resource);
  if (!audience) throw new HttpError(400, "This request is for a resource of another server");
  return audience;
}

/**
 * The consent page: what is asked, and by whom. Loading it renews the
 * request's time (a step-up login on the way to it takes a while).
 */
async function showRequest(server: Server, c: Context<Env>) {
  const found = await pendingRequest(server, c.req.param("id") ?? "");
  if (!found) return c.json(EXPIRED, 404);
  const { request, client } = found;
  const [renewed] = await server.db
    .update(oauthRequests)
    .set({ expires: sql`now() + make_interval(secs => ${REQUEST_TTL_S})` })
    .where(eq(oauthRequests.id, request.id))
    .returning({ expires: oauthRequests.expires });
  const known = knownClient(client.clientId);
  const redirect = new URL(request.redirectUri);
  const audience = requestAudience(baseUrl(server, c), request.resource);
  const info: OAuthRequestInfo = {
    client: {
      clientId: client.clientId,
      name: client.name,
      known: known ? knownClientInfo(known) : null,
      // A home page the client states proves nothing; the host its metadata document is served from does
      verifiedHost: client.kind === "metadata" ? new URL(client.clientId).host : null,
      redirectHost: redirect.host || request.redirectUri,
      loopback: isLoopbackRedirect(redirect),
    },
    audience,
    scopes: request.scopes,
    confirmation: confirmationFor(client, audience, redirect),
    expires: renewed?.expires ?? request.expires,
  };
  return c.json(info);
}

/** The researcher allows the request: it gets a code, and the browser goes back to the client with it. */
async function approveRequest(server: Server, c: Context<Env>) {
  const researcher = c.get("researcher");
  // Allowing access is sensitive, as making a key by hand: never with an API key, and with a recent second factor
  await checkSensitive(server, researcher);
  const body = await parseJson(c, OAuthApproveSchema);
  const found = await pendingRequest(server, c.req.param("id") ?? "");
  if (!found) return c.json(EXPIRED, 404);
  const { request } = found;
  // Not only the page: a client is allowed only once confirmed
  if (!body.confirmed)
    throw new HttpError(400, "Confirm first that you started this connection yourself", "confirmation_required");
  const base = baseUrl(server, c);
  const problem = oauthScopesProblem(requestAudience(base, request.resource), body.scopes);
  if (problem) throw new HttpError(400, problem);
  // At most what the client asked for (which keeps coders:details with results:read)
  const scopes = body.scopes.filter((s) => request.scopes.includes(s));
  if (scopes.length === 0) throw new HttpError(400, "Allow at least one of the scopes the assistant asked for");
  await checkKeyStudies(server, researcher, body.studies);
  const code = CODE_PREFIX + randomToken();
  // Answered once: the request now holds the code
  const [approved] = await server.db
    .update(oauthRequests)
    .set({
      userId: researcher.userId,
      scopes,
      lifetimeDays: body.lifetimeDays,
      studyIds: body.studies?.length ? body.studies : null,
      codeHash: sha256Hex(code),
      codeExpires: sql`now() + make_interval(secs => ${CODE_TTL_S})`,
    })
    .where(and(eq(oauthRequests.id, request.id), isNull(oauthRequests.userId)))
    .returning({ id: oauthRequests.id });
  if (!approved) return c.json(EXPIRED, 404);
  const redirect: OAuthRedirect = {
    redirectTo: withParams(request.redirectUri, { code, state: request.state, iss: base }),
  };
  return c.json(redirect);
}

/** The researcher denies the request: it goes, and the browser goes back to the client with an error. */
async function denyRequest(server: Server, c: Context<Env>) {
  const found = await pendingRequest(server, c.req.param("id") ?? "");
  if (!found) return c.json(EXPIRED, 404);
  const { request } = found;
  await server.db.delete(oauthRequests).where(eq(oauthRequests.id, request.id));
  const redirect: OAuthRedirect = {
    redirectTo: withParams(request.redirectUri, {
      error: "access_denied",
      error_description: "The researcher did not allow access",
      state: request.state,
      iss: baseUrl(server, c),
    }),
  };
  return c.json(redirect);
}

/** What a token request holds to exchange a code. */
interface TokenRequest {
  code: string;
  verifier: string;
  clientId: string;
  redirectUri: string;
  /** The resource, if the client names it here too. */
  resource: string | undefined;
}

/** A token request's fields, or an OAuth error response. */
function readTokenRequest(c: Context<Env>, f: Record<string, string>, base: string): TokenRequest | Response {
  if (f.grant_type !== "authorization_code") return oauthError(c, "unsupported_grant_type", "Only authorization_code");
  if (f.resource && !audienceOf(base, f.resource))
    return oauthError(c, "invalid_target", `resource: ${resourceUrl(base, "mcp")} or ${resourceUrl(base, "api")}`);
  const { code, code_verifier: verifier, client_id: clientId, redirect_uri: redirectUri } = f;
  if (!code || !verifier || !clientId || !redirectUri)
    return oauthError(c, "invalid_request", "code, code_verifier, client_id and redirect_uri are required");
  if (!PKCE_VERIFIER.test(verifier))
    return oauthError(c, "invalid_request", "code_verifier: 43 to 128 of the characters A-Z, a-z, 0-9, -._~");
  return { code, verifier, clientId, redirectUri, resource: f.resource || undefined };
}

/** The code (with the PKCE verifier) for a new key. */
async function token(server: Server, c: Context<Env>) {
  const base = baseUrl(server, c);
  const tokenRequest = readTokenRequest(c, await formFields(c), base);
  if (tokenRequest instanceof Response) return tokenRequest;
  const result = await exchangeCode(server, base, tokenRequest);
  if (!("key" in result)) return oauthError(c, result.code ?? "invalid_grant", result.error);

  const { key, lifetimeS, userId } = result;
  // The address the key went to: the application's
  const address = recordedAddress(c, server.trustProxy);
  const made = { keyId: key.id, label: key.label, scopes: key.scopes, studies: key.studies };
  await securityLog(
    server.db,
    userId,
    "api_key_created",
    { ...made, expiresAt: key.expiresAt, audience: key.audience, via: "web", client: tokenRequest.clientId },
    address,
  );
  c.header("cache-control", "no-store");
  return c.json({
    access_token: key.key,
    token_type: "Bearer",
    expires_in: lifetimeS,
    scope: key.scopes.join(" "),
  });
}

/**
 * Exchanges a code for a new key. One transaction, holding the request's
 * row: a code is spent by its first use, even a failed one, and a second use
 * waits for the first and then revokes the key it made.
 */
function exchangeCode(server: Server, base: string, t: TokenRequest): Promise<TokenResult> {
  return server.db.transaction(async (tx): Promise<TokenResult> => {
    const [row] = await tx
      .select({
        request: oauthRequests,
        clientName: oauthClients.name,
        fresh: sql<boolean>`${oauthRequests.codeExpires} > now()`,
      })
      .from(oauthRequests)
      .innerJoin(oauthClients, eq(oauthClients.clientId, oauthRequests.clientId))
      .where(eq(oauthRequests.codeHash, sha256Hex(t.code)))
      .for("update", { of: oauthRequests });
    if (!row) return { error: "Unknown code" };
    const { request } = row;
    if (request.usedAt) {
      // A code coming back means someone else may have it: the key made from it goes
      if (request.apiKeyId) await revokeApiKeyById(tx, request.apiKeyId);
      return { error: "This code was already used" };
    }
    await tx
      .update(oauthRequests)
      .set({ usedAt: sql`now()` })
      .where(eq(oauthRequests.id, request.id));
    const problem = codeProblem(row.fresh, request, t);
    if (problem) return problem;
    const audience = audienceOf(base, request.resource);
    if (!audience) return { error: "This code is for a resource of another server", code: "invalid_target" };
    const lifetimeS = request.lifetimeDays! * 24 * 60 * 60;
    const key = await createApiKey(tx, request.userId!, {
      label: row.clientName,
      scopes: request.scopes,
      audience,
      studies: request.studyIds,
      expiresAt: new Date(Date.now() + lifetimeS * 1000),
      clientId: request.clientId,
    });
    await tx.update(oauthRequests).set({ apiKeyId: key.id }).where(eq(oauthRequests.id, request.id));
    return { key, lifetimeS, userId: request.userId! };
  });
}

/** Why an unused code may not be exchanged with this token request; null: it may. */
function codeProblem(
  fresh: boolean,
  request: typeof oauthRequests.$inferSelect,
  t: TokenRequest,
): Extract<TokenResult, { error: string }> | null {
  if (!fresh) return { error: "This code has expired" };
  if (request.clientId !== t.clientId) return { error: "This code is for another client" };
  // The authorization request always has one (it is required there): the same one, exactly
  if (t.redirectUri !== request.redirectUri) return { error: "redirect_uri does not match" };
  if (challengeOf(t.verifier) !== request.codeChallenge) return { error: "code_verifier does not match" };
  // A resource named here too must be the authorization request's
  if (t.resource && t.resource !== request.resource)
    return { error: "resource does not match the authorization request", code: "invalid_target" };
  return null;
}
