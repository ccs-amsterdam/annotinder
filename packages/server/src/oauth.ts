import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { createHash, randomBytes } from "node:crypto";
import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import {
  OAUTH_SCOPES,
  OAuthApproveSchema,
  type ApiKeyCreated,
  type OAuthRedirect,
  type OAuthRequestInfo,
} from "@annotinder/contracts";
import type { Env, Server } from "./context.js";
import { oauthClients, oauthRequests } from "./db/schema/index.js";
import { checkSensitive, requireResearcher } from "./researcher/auth.js";
import { createApiKey, revokeApiKeyById } from "./shared/accounts.js";
import { randomToken, sha256Hex } from "./shared/crypto.js";
import { HttpError } from "./shared/http.js";
import { parseJson } from "./shared/request.js";
import { securityLog } from "./shared/securityLog.js";

// AI assistants (docs/api/mcp.md). AnnoTinder is a small OAuth 2.1
// authorization server for its own MCP endpoint (mcp/), following the MCP
// authorization spec, that hands out API keys:
//
// - Discovery: `/.well-known/oauth-protected-resource` (RFC 9728) names this
//   server as the authorization server; `/.well-known/oauth-authorization-server`
//   (RFC 8414) its endpoints.
// - Clients: a client ID metadata document (the `client_id` is an https URL
//   we fetch), or dynamic client registration (RFC 7591, `/api/oauth/register`).
//   All clients are public: PKCE (S256) is required, no client secrets.
// - `/api/oauth/authorize` checks the request and sends the browser to the
//   consent page (`/research/connect`): the researcher logs in as usual and
//   allows the client, with scopes and a lifetime (a sensitive action, like
//   making a key by hand: a recent second factor, step-up). The browser then
//   goes back to the client with a code.
// - `/api/oauth/token`: the code (with the PKCE verifier) for a new API key,
//   returned as the access token with its `expires_in`. No refresh tokens:
//   when the key expires, the researcher connects again. A code works once;
//   one coming back revokes the key made from it.
// The key is like any other (shared/accounts.ts): it shows in the
// researcher's key list, where revoking it ends the connection.

const CODE_TTL_S = 5 * 60;
const REQUEST_TTL_S = 10 * 60;
/** How long a fetched client metadata document is trusted. */
const METADATA_TTL_MS = 60 * 60 * 1000;
const METADATA_MAX_BYTES = 64 * 1024;
const CODE_PREFIX = "atc_";

/** Where browsers and clients reach this server: the configured public URL, else the request's origin. */
export function baseUrl(server: Server, c: Context): string {
  return server.login?.publicUrl ?? new URL(c.req.url).origin;
}

/** The MCP endpoint: the resource keys from here are for (RFC 8707). */
export const mcpResource = (base: string) => `${base}/api/mcp`;

/** The protected resource metadata URL for the MCP endpoint (RFC 9728, with the resource's path). */
export const resourceMetadataUrl = (base: string) => `${base}/.well-known/oauth-protected-resource/api/mcp`;

// ---- clients -----------------------------------------------------------------

type ClientRow = typeof oauthClients.$inferSelect;

const BAD_SCHEMES = new Set(["javascript:", "data:", "file:", "vbscript:", "blob:", "about:"]);
const isLoopback = (url: URL) => ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);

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
  if (url.protocol !== "http:" || !isLoopback(url)) return false;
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

/** Whether an address is private, loopback or otherwise not on the public internet. */
function privateAddress(address: string): boolean {
  if (isIP(address) === 4) {
    const [a, b] = address.split(".").map(Number) as [number, number];
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    );
  }
  const v6 = address.toLowerCase();
  if (v6.startsWith("::ffff:")) return privateAddress(v6.slice(7));
  return v6 === "::1" || v6 === "::" || v6.startsWith("fc") || v6.startsWith("fd") || v6.startsWith("fe80");
}

/**
 * Fetches a client metadata document, refusing hosts on private networks
 * (the server must not be a way into them). The address is checked before
 * the request; a host that changes its address in between (DNS rebinding)
 * could still slip through, hence the short timeout, no redirects, and the
 * size limit.
 */
export async function fetchPublic(url: string): Promise<Response> {
  const { hostname } = new URL(url);
  const host = hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (addresses.length === 0 || addresses.some((a) => privateAddress(a.address)))
    throw new Error("not a public address");
  return fetch(url, { redirect: "error", signal: AbortSignal.timeout(5000), headers: { accept: "application/json" } });
}

/** Reads a client metadata document (the `client_id` URL): its name, home page and redirect URIs. */
async function fetchClientMetadata(
  server: Server,
  clientId: string,
): Promise<Pick<ClientRow, "clientId" | "name" | "uri" | "redirectUris"> | null> {
  let res: Response;
  try {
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

/** The client with this id: registered here, or its metadata document (fetched, and again after an hour). */
async function findClient(server: Server, clientId: string): Promise<ClientRow | null> {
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

const isOAuthScope = (s: string): s is (typeof OAUTH_SCOPES)[number] => (OAUTH_SCOPES as readonly string[]).includes(s);

/** What exchanging a code gives: a new key, or why not. */
type TokenResult = { error: string } | { key: ApiKeyCreated; lifetimeS: number; userId: number };

const EXPIRED = {
  error: "This request has expired: start connecting again from the assistant",
  code: "request_expired",
};

// ---- routes ------------------------------------------------------------------

/** Discovery documents, at the origin's root (outside /api). */
export function oauthDiscovery(server: Server): Hono<Env> {
  const app = new Hono<Env>();
  app.use("/.well-known/*", cors());
  const resourceMetadata = (c: Context) => {
    const base = baseUrl(server, c);
    return c.json({
      resource: mcpResource(base),
      authorization_servers: [base],
      scopes_supported: [...OAUTH_SCOPES],
      bearer_methods_supported: ["header"],
      resource_name: "AnnoTinder",
      resource_documentation: `${base}/research`,
    });
  };
  app.get("/.well-known/oauth-protected-resource/api/mcp", resourceMetadata);
  app.get("/.well-known/oauth-protected-resource", resourceMetadata);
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
      scopes_supported: [...OAUTH_SCOPES],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    });
  };
  app.get("/.well-known/oauth-authorization-server", serverMetadata);
  // Some clients look for the OpenID name of the same document
  app.get("/.well-known/openid-configuration", serverMetadata);
  return app;
}

/** The OAuth endpoints and the consent page's API (under /api). */
export function oauth(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();
  // Clients call these from their own origins (no cookies)
  for (const path of ["/oauth/register", "/oauth/token"]) app.use(path, cors({ exposeHeaders: ["WWW-Authenticate"] }));

  // Dynamic client registration (RFC 7591): public clients only.
  app.post("/oauth/register", async (c) => {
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
      return oauthError(
        c,
        "invalid_client_metadata",
        "Only public clients (token_endpoint_auth_method none), with PKCE",
      );
    const name = clientName(body.client_name) ?? "An AI assistant";
    const uri = clientUri(body.client_uri);
    const clientId = `atclient_${randomBytes(16).toString("base64url")}`;
    await db.insert(oauthClients).values({ clientId, kind: "registered", name, uri, redirectUris });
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
  });

  // The authorization request: checked, kept, and the browser goes to the consent page.
  app.get("/oauth/authorize", async (c) => {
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
    const back = (error: string, description: string) =>
      c.redirect(withParams(q.redirect_uri!, { error, error_description: description, state: q.state, iss: base }));
    if (q.response_type !== "code") return back("unsupported_response_type", "Only response_type=code");
    if (!q.code_challenge || q.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(q.code_challenge))
      return back("invalid_request", "PKCE is required: code_challenge with code_challenge_method=S256");
    if (q.resource && q.resource !== mcpResource(base))
      return back("invalid_target", `The only resource here is ${mcpResource(base)}`);
    const requested = (q.scope ?? OAUTH_SCOPES.join(" ")).split(" ").filter(Boolean);
    if (requested.length === 0 || !requested.every(isOAuthScope))
      return back("invalid_scope", `Scopes: ${OAUTH_SCOPES.join(", ")}`);
    const id = randomToken();
    await db.insert(oauthRequests).values({
      id,
      clientId: client.clientId,
      redirectUri: q.redirect_uri,
      codeChallenge: q.code_challenge,
      scopes: OAUTH_SCOPES.filter((s) => requested.includes(s)),
      state: q.state ?? null,
      resource: mcpResource(base),
      expires: sql`now() + make_interval(secs => ${REQUEST_TTL_S})`,
    });
    // Requests that were never answered, and codes long used or expired
    await db.delete(oauthRequests).where(lt(oauthRequests.expires, sql`now() - interval '1 day'`));
    return c.redirect(`/research/connect?request=${encodeURIComponent(id)}`);
  });

  /** A request waiting for consent (not yet answered, not expired), with its client. */
  const pendingRequest = async (id: string) => {
    const [row] = await db
      .select({ request: oauthRequests, client: oauthClients })
      .from(oauthRequests)
      .innerJoin(oauthClients, eq(oauthClients.clientId, oauthRequests.clientId))
      .where(and(eq(oauthRequests.id, id), isNull(oauthRequests.userId), gt(oauthRequests.expires, sql`now()`)));
    return row ?? null;
  };

  // The consent page: what is asked, and by whom
  app.get("/oauth/requests/:id", requireResearcher(server), async (c) => {
    const found = await pendingRequest(c.req.param("id") ?? "");
    if (!found) return c.json(EXPIRED, 404);
    const { request, client } = found;
    const info: OAuthRequestInfo = {
      client: {
        clientId: client.clientId,
        name: client.name,
        uri: client.uri,
        redirectHost: new URL(request.redirectUri).host || request.redirectUri,
      },
      scopes: request.scopes,
      expires: request.expires,
    };
    return c.json(info);
  });

  app.post("/oauth/requests/:id/approve", requireResearcher(server), async (c) => {
    const researcher = c.get("researcher");
    // Allowing access is sensitive, as making a key by hand: never with an API key, and with a recent second factor
    await checkSensitive(server, researcher);
    const body = await parseJson(c, OAuthApproveSchema);
    const found = await pendingRequest(c.req.param("id") ?? "");
    if (!found) return c.json(EXPIRED, 404);
    const { request } = found;
    // At most what the client asked for
    const scopes = body.scopes.filter((s) => request.scopes.includes(s));
    if (scopes.length === 0) throw new HttpError(400, "Allow at least one of the scopes the assistant asked for");
    const code = CODE_PREFIX + randomToken();
    // Answered once: the request now holds the code
    const [approved] = await db
      .update(oauthRequests)
      .set({
        userId: researcher.userId,
        scopes,
        lifetimeDays: body.lifetimeDays,
        codeHash: sha256Hex(code),
        codeExpires: sql`now() + make_interval(secs => ${CODE_TTL_S})`,
      })
      .where(and(eq(oauthRequests.id, request.id), isNull(oauthRequests.userId)))
      .returning({ id: oauthRequests.id });
    if (!approved) return c.json(EXPIRED, 404);
    const redirect: OAuthRedirect = {
      redirectTo: withParams(request.redirectUri, { code, state: request.state, iss: baseUrl(server, c) }),
    };
    return c.json(redirect);
  });

  app.post("/oauth/requests/:id/deny", requireResearcher(server), async (c) => {
    const found = await pendingRequest(c.req.param("id") ?? "");
    if (!found) return c.json(EXPIRED, 404);
    const { request } = found;
    await db.delete(oauthRequests).where(eq(oauthRequests.id, request.id));
    const redirect: OAuthRedirect = {
      redirectTo: withParams(request.redirectUri, {
        error: "access_denied",
        error_description: "The researcher did not allow access",
        state: request.state,
        iss: baseUrl(server, c),
      }),
    };
    return c.json(redirect);
  });

  // The code (with the PKCE verifier) for a new API key
  app.post("/oauth/token", async (c) => {
    const f = await formFields(c);
    const base = baseUrl(server, c);
    if (f.grant_type !== "authorization_code")
      return oauthError(c, "unsupported_grant_type", "Only authorization_code");
    if (f.resource && f.resource !== mcpResource(base))
      return oauthError(c, "invalid_target", `The only resource here is ${mcpResource(base)}`);
    const { code, code_verifier: verifier, client_id: clientId, redirect_uri: redirectUri } = f;
    if (!code || !verifier || !clientId)
      return oauthError(c, "invalid_request", "code, code_verifier and client_id are required");

    // One transaction, holding the request's row: a code is spent by its first use, even a
    // failed one, and a second use waits for the first and then revokes the key it made.
    const result = await db.transaction(async (tx): Promise<TokenResult> => {
      const [row] = await tx
        .select({
          request: oauthRequests,
          clientName: oauthClients.name,
          fresh: sql<boolean>`${oauthRequests.codeExpires} > now()`,
        })
        .from(oauthRequests)
        .innerJoin(oauthClients, eq(oauthClients.clientId, oauthRequests.clientId))
        .where(eq(oauthRequests.codeHash, sha256Hex(code)))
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
      if (!row.fresh) return { error: "This code has expired" };
      if (request.clientId !== clientId) return { error: "This code is for another client" };
      if (redirectUri !== undefined && redirectUri !== request.redirectUri)
        return { error: "redirect_uri does not match" };
      if (challengeOf(verifier) !== request.codeChallenge) return { error: "code_verifier does not match" };
      const lifetimeS = request.lifetimeDays! * 24 * 60 * 60;
      const key = await createApiKey(tx, request.userId!, {
        label: row.clientName,
        scopes: request.scopes,
        expiresAt: new Date(Date.now() + lifetimeS * 1000),
        clientId: request.clientId,
      });
      await tx.update(oauthRequests).set({ apiKeyId: key.id }).where(eq(oauthRequests.id, request.id));
      return { key, lifetimeS, userId: request.userId! };
    });
    if (!("key" in result)) return oauthError(c, "invalid_grant", result.error);

    const { key, lifetimeS, userId } = result;
    await securityLog(db, userId, "api_key_created", {
      keyId: key.id,
      label: key.label,
      scopes: key.scopes,
      expiresAt: key.expiresAt,
      via: "oauth",
      client: clientId,
    });
    c.header("cache-control", "no-store");
    return c.json({
      access_token: key.key,
      token_type: "Bearer",
      expires_in: lifetimeS,
      scope: key.scopes.join(" "),
    });
  });

  return app;
}
