import { createHash, randomBytes } from "node:crypto";
import { expect } from "vitest";
import type { Db } from "../db/index.js";
import { createApp } from "../app.js";
import { createSession } from "../shared/sessions.js";
import { ensureUser, setServerRole } from "../shared/accounts.js";

// Test helpers for AI assistants (oauth.ts, mcp/): an MCP client registers,
// the researcher allows it on the consent page, and the client exchanges the
// code for an API key.

export const BASE = "http://localhost";
export const REDIRECT = "https://assistant.example/callback";

type App = ReturnType<typeof createApp>;

/** An app whose client metadata documents come from `documents` (the fake internet). */
export function appWithDocuments(db: Db, documents: Map<string, unknown>): App {
  return createApp(db, {
    fetchClientMetadata: async (url) =>
      documents.has(url)
        ? new Response(JSON.stringify(documents.get(url)), { status: 200 })
        : new Response("not found", { status: 404 }),
  });
}

/** A researcher's web session (a recent login unless `stale`, with a second factor unless not `mfa`), as request headers. */
export async function researcher(
  db: Db,
  email: string,
  { stale = false, mfa = true } = {},
): Promise<Record<string, string>> {
  const user = await ensureUser(db, email);
  await setServerRole(db, user.id, "researcher");
  const authTime = stale ? new Date(Date.now() - 60 * 60 * 1000) : new Date();
  const key = await createSession(db, user.id, { mfa, authTime, issuer: "https://idp.test" });
  return { cookie: `annotinder_session=${key}`, "x-annotinder": "1", "content-type": "application/json" };
}

/** A new study; `extra`: more of its `POST /study` body, e.g. its security. */
export async function createStudy(
  app: App,
  headers: Record<string, string>,
  name = "Pilot",
  extra: object = {},
): Promise<number> {
  const res = await app.request("/api/study", {
    method: "POST",
    headers,
    body: JSON.stringify({ kind: "crowd", name, ...extra }),
  });
  expect(res.status, await res.clone().text()).toBe(201);
  return ((await res.json()) as { id: number }).id;
}

export const pkce = () => {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
};

export async function register(app: App, redirectUris = [REDIRECT]): Promise<string> {
  const res = await app.request("/api/oauth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_name: "Test assistant", redirect_uris: redirectUris }),
  });
  expect(res.status, await res.clone().text()).toBe(201);
  return ((await res.json()) as { client_id: string }).client_id;
}

/** Starts authorizing: the request id the consent page gets (or the response, if it isn't a redirect to it). */
export async function authorize(app: App, clientId: string, challenge: string, extra: Record<string, string> = {}) {
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: "xyz",
    scope: "studies:read studies:create studies:write studies:deploy units:read results:read",
    resource: `${BASE}/api/mcp`,
    ...extra,
  });
  const res = await app.request(`/api/oauth/authorize?${query}`);
  const location = res.headers.get("location") ?? "";
  const match = /^\/research\/connect\?request=(.+)$/.exec(location);
  return { res, location, requestId: match ? decodeURIComponent(match[1]!) : null };
}

/** The researcher allows a request, having ticked its confirmation (unless `body` sets `confirmed: undefined`). */
export function approve(
  app: App,
  requestId: string,
  headers: Record<string, string>,
  body: Record<string, unknown> = { scopes: ["studies:read", "studies:write"], lifetimeDays: 30 },
) {
  return app.request(`/api/oauth/requests/${requestId}/approve`, {
    method: "POST",
    headers,
    body: JSON.stringify({ confirmed: true, ...body }),
  });
}

export async function token(app: App, fields: Record<string, string>) {
  const res = await app.request("/api/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(fields).toString(),
  });
  return { status: res.status, body: (await res.json()) as Record<string, string | number> };
}

/** The code in an approval's redirect. */
export async function codeOf(approved: Response): Promise<string> {
  expect(approved.status, await approved.clone().text()).toBe(200);
  return new URL(((await approved.json()) as { redirectTo: string }).redirectTo).searchParams.get("code")!;
}

/** The whole flow: an assistant connected by `headers`' researcher, with its key (the access token). */
export async function connect(
  app: App,
  headers: Record<string, string>,
  scopes = ["studies:read", "studies:create", "studies:write"],
  studies?: number[],
) {
  const clientId = await register(app);
  const { verifier, challenge } = pkce();
  const { requestId } = await authorize(app, clientId, challenge);
  const code = await codeOf(await approve(app, requestId!, headers, { scopes, studies, lifetimeDays: 30 }));
  const tokens = await token(app, {
    grant_type: "authorization_code",
    code,
    code_verifier: verifier,
    client_id: clientId,
    redirect_uri: REDIRECT,
  });
  expect(tokens.status).toBe(200);
  return { clientId, key: tokens.body.access_token as string, tokens: tokens.body };
}
