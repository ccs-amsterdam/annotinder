import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../db/index.js";
import type { createApp } from "../app.js";
import { createApiKey, ensureUser } from "../shared/accounts.js";
import { sweepExpiredSessions, DEFAULT_LOGIN_LIMITS } from "../shared/sessions.js";
import { emptyDb, query } from "./testDb.js";
import {
  BASE,
  REDIRECT,
  appWithDocuments,
  approve,
  authorize,
  codeOf,
  connect,
  createStudy,
  pkce,
  register,
  researcher,
  token,
} from "./oauthFlow.js";

// AI assistants connecting (oauth.ts, docs/api/mcp.md): discovery, client
// registration, the consent page, and a code exchanged once for an API key.

let db: Db;
let app: ReturnType<typeof createApp>;
/** Client metadata documents the (fake) internet serves. */
let documents: Map<string, unknown>;

beforeEach(async () => {
  db = await emptyDb();
  documents = new Map();
  app = appWithDocuments(db, documents);
});

const requestInfo = async (requestId: string, headers: Record<string, string>) =>
  app.request(`/api/oauth/requests/${requestId}`, { headers });

describe("discovery", () => {
  it("names this server as the authorization server of the MCP endpoint, and its endpoints", async () => {
    const resource = (await (await app.request("/.well-known/oauth-protected-resource/api/mcp")).json()) as Record<
      string,
      unknown
    >;
    expect(resource).toMatchObject({
      resource: `${BASE}/api/mcp`,
      authorization_servers: [BASE],
      scopes_supported: [
        "studies:read",
        "studies:create",
        "studies:write",
        "studies:deploy",
        "units:read",
        "results:read",
      ],
    });
    const server = (await (await app.request("/.well-known/oauth-authorization-server")).json()) as Record<
      string,
      unknown
    >;
    expect(server).toMatchObject({
      issuer: BASE,
      authorization_endpoint: `${BASE}/api/oauth/authorize`,
      token_endpoint: `${BASE}/api/oauth/token`,
      registration_endpoint: `${BASE}/api/oauth/register`,
      grant_types_supported: ["authorization_code"],
      code_challenge_methods_supported: ["S256"],
      client_id_metadata_document_supported: true,
    });
    expect(server.scopes_supported).toContain("coders:details");
  });

  it("lists coders' personal data for the API only", async () => {
    const scopesOf = async (path: string) =>
      ((await (await app.request(path)).json()) as { scopes_supported: string[] }).scopes_supported;
    expect(await scopesOf("/.well-known/oauth-protected-resource/api")).toContain("coders:details");
    expect(await scopesOf("/.well-known/oauth-protected-resource/api/mcp")).not.toContain("coders:details");
    expect(await scopesOf("/.well-known/oauth-protected-resource")).not.toContain("coders:details");
  });
});

describe("coders' personal data", () => {
  const API = { resource: `${BASE}/api` };

  it("goes to an API key that asked for it with results:read, when allowed", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const clientId = await register(app);
    const { verifier, challenge } = pkce();
    const { requestId } = await authorize(app, clientId, challenge, { ...API, scope: "results:read coders:details" });
    const info = (await (await requestInfo(requestId!, jane)).json()) as { audience: string; scopes: string[] };
    expect(info).toMatchObject({ audience: "api", scopes: ["results:read", "coders:details"] });
    const body = { scopes: ["results:read", "coders:details"], lifetimeDays: 30 };
    const code = await codeOf(await approve(app, requestId!, jane, body));
    const fields = { grant_type: "authorization_code", client_id: clientId, redirect_uri: REDIRECT };
    const tokens = await token(app, { ...fields, code, code_verifier: verifier });
    expect(tokens.body.scope).toBe("results:read coders:details");
  });

  it("is refused without results:read, and always for an MCP key", async () => {
    const clientId = await register(app);
    const { challenge } = pkce();
    const errorOf = async (extra: Record<string, string>) => {
      const url = new URL((await authorize(app, clientId, challenge, extra)).location);
      return [url.searchParams.get("error"), url.searchParams.get("error_description")];
    };
    expect(await errorOf({ ...API, scope: "studies:read coders:details" })).toEqual([
      "invalid_scope",
      "Coders' personal data (coders:details) needs results:read too",
    ]);
    expect(await errorOf({ scope: "results:read coders:details" })).toEqual([
      "invalid_scope",
      "An MCP key never gets coders' personal data (coders:details)",
    ]);
  });

  it("is never asked for by default", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const clientId = await register(app);
    for (const resource of [`${BASE}/api`, `${BASE}/api/mcp`]) {
      const query = new URLSearchParams({
        response_type: "code",
        client_id: clientId,
        redirect_uri: REDIRECT,
        code_challenge: pkce().challenge,
        code_challenge_method: "S256",
        resource,
      });
      const location = (await app.request(`/api/oauth/authorize?${query}`)).headers.get("location") ?? "";
      const requestId = decodeURIComponent(location.split("request=")[1]!);
      const info = (await (await requestInfo(requestId, jane)).json()) as { scopes: string[] };
      expect(info.scopes).toContain("results:read");
      expect(info.scopes).not.toContain("coders:details");
    }
  });

  it("can't be added when allowing an MCP key", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const clientId = await register(app);
    const { requestId } = await authorize(app, clientId, pkce().challenge);
    const res = await approve(app, requestId!, jane, { scopes: ["results:read", "coders:details"], lifetimeDays: 30 });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "An MCP key never gets coders' personal data (coders:details)" });
    // Nor without results:read for an API key
    const api = await authorize(app, clientId, pkce().challenge, { ...API, scope: "results:read coders:details" });
    expect((await approve(app, api.requestId!, jane, { scopes: ["coders:details"], lifetimeDays: 30 })).status).toBe(
      400,
    );
  });
});

describe("authorizing", () => {
  it("refuses unknown clients and unregistered redirect URIs without redirecting", async () => {
    const { challenge } = pkce();
    expect((await authorize(app, "nobody", challenge)).res.status).toBe(400);
    const clientId = await register(app);
    const wrong = await authorize(app, clientId, challenge, { redirect_uri: "https://evil.example/cb" });
    expect(wrong.res.status).toBe(400);
    expect(wrong.location).toBe("");
  });

  it("requires PKCE (S256) and known scopes, sent back to the client as errors", async () => {
    const clientId = await register(app);
    const plain = new URL((await authorize(app, clientId, "x", { code_challenge_method: "plain" })).location);
    expect(plain.origin + plain.pathname).toBe(REDIRECT);
    expect(plain.searchParams.get("error")).toBe("invalid_request");
    expect(plain.searchParams.get("state")).toBe("xyz");
    // Coders' personal data is never for an AI assistant (an MCP key)
    const { challenge } = pkce();
    for (const scope of ["coders:details", "studies:read nonsense", ""]) {
      const res = new URL((await authorize(app, clientId, challenge, { scope })).location);
      expect(res.searchParams.get("error")).toBe("invalid_scope");
    }
  });

  it("reads a client metadata document as the client", async () => {
    const clientId = "https://assistant.example/client.json";
    documents.set(clientId, { client_id: clientId, client_name: "Doc assistant", redirect_uris: [REDIRECT] });
    const headers = await researcher(db, "jane@uni.nl");
    const { challenge } = pkce();
    const { requestId } = await authorize(app, clientId, challenge);
    expect(requestId).toBeTruthy();
    const info = (await (await requestInfo(requestId!, headers)).json()) as {
      client: { name: string; verifiedHost: string | null };
      scopes: string[];
    };
    expect(info.client).toMatchObject({ name: "Doc assistant", verifiedHost: "assistant.example" });
    expect(info.scopes).toEqual([
      "studies:read",
      "studies:create",
      "studies:write",
      "studies:deploy",
      "units:read",
      "results:read",
    ]);
    // A document that isn't about itself is not trusted
    const other = "https://assistant.example/other.json";
    documents.set(other, { client_id: clientId, redirect_uris: [REDIRECT] });
    expect((await authorize(app, other, challenge)).res.status).toBe(400);
  });

  it("asks for a recent second factor, never accepts an API key, and allows no more than was asked", async () => {
    const clientId = await register(app);
    const { challenge } = pkce();
    const { requestId } = await authorize(app, clientId, challenge, { scope: "studies:read" });
    // A login without a recent second factor: step up first
    const stale = await researcher(db, "jane@uni.nl", { stale: true });
    const res = await approve(app, requestId!, stale);
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "step_up_required" });
    // An API key can't allow access
    const user = await ensureUser(db, "jane@uni.nl");
    const key = (await createApiKey(db, user.id, { label: "script" })).key;
    const asKey = await approve(app, requestId!, {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
    });
    expect(await asKey.json()).toMatchObject({ code: "not_with_api_key" });
    // Writing wasn't asked for: only reading is allowed
    const jane = await researcher(db, "jane@uni.nl");
    const approved = await approve(app, requestId!, jane, { scopes: ["studies:write"], lifetimeDays: 30 });
    expect(approved.status).toBe(400);
    expect((await approve(app, requestId!, jane, { scopes: ["studies:read"], lifetimeDays: 90 })).status).toBe(200);
    // Answered once
    expect((await requestInfo(requestId!, jane)).status).toBe(404);
  });

  it("says a client that registered itself is unverified, whatever home page it states", async () => {
    const res = await app.request("/api/oauth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ client_name: "Claude", client_uri: "https://claude.ai", redirect_uris: [REDIRECT] }),
    });
    const { client_id: clientId } = (await res.json()) as { client_id: string };
    const { requestId } = await authorize(app, clientId, pkce().challenge);
    const info = (await (await requestInfo(requestId!, await researcher(db, "jane@uni.nl"))).json()) as {
      client: Record<string, unknown>;
    };
    expect(info.client).toEqual({
      clientId,
      name: "Claude",
      known: null,
      verifiedHost: null,
      redirectHost: "assistant.example",
      loopback: false,
    });
  });

  it("sends a denial back to the client", async () => {
    const clientId = await register(app);
    const { challenge } = pkce();
    const { requestId } = await authorize(app, clientId, challenge);
    const jane = await researcher(db, "jane@uni.nl");
    const res = await app.request(`/api/oauth/requests/${requestId}/deny`, { method: "POST", headers: jane });
    const url = new URL(((await res.json()) as { redirectTo: string }).redirectTo);
    expect(url.searchParams.get("error")).toBe("access_denied");
    expect(url.searchParams.get("state")).toBe("xyz");
    expect((await approve(app, requestId!, jane)).status).toBe(404);
  });
});

describe("the token endpoint", () => {
  it("exchanges a code for an API key with the allowed scopes and lifetime, and no refresh token", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane);
    const { key, tokens } = await connect(app, jane, ["studies:read"]);
    expect(tokens).toMatchObject({ token_type: "Bearer", expires_in: 30 * 24 * 60 * 60, scope: "studies:read" });
    expect(tokens).not.toHaveProperty("refresh_token");
    expect(key).toMatch(/^atk_/);
    // The key works only through the MCP endpoint: the REST API refuses it
    const headers = { authorization: `Bearer ${key}` };
    const rest = await app.request(`/api/study/${studyId}/overview`, { headers });
    expect(rest.status).toBe(403);
    expect(await rest.json()).toMatchObject({ code: "wrong_audience" });
    // It is in the researcher's key list, with the assistant's name
    const keys = (await (await app.request("/api/me/keys", { headers: jane })).json()) as {
      label: string;
      client: string;
      scopes: string[];
      expiresAt: string;
    }[];
    expect(keys).toEqual([
      expect.objectContaining({ label: "Test assistant", client: "Test assistant", scopes: ["studies:read"] }),
    ]);
    expect(new Date(keys[0]!.expiresAt).getTime()).toBeGreaterThan(Date.now() + 29 * 24 * 60 * 60 * 1000);
    expect(await query(db, "SELECT event, details->>'via' AS via FROM security_log")).toEqual([
      { event: "api_key_created", via: "web" },
    ]);
  });

  it("spends a code on a failed attempt, and revokes the key when a used code comes back", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const clientId = await register(app);
    // A wrong verifier spends the code
    const first = pkce();
    const a = await authorize(app, clientId, first.challenge);
    const codeA = await codeOf(await approve(app, a.requestId!, jane));
    const fields = { grant_type: "authorization_code", client_id: clientId, redirect_uri: REDIRECT };
    expect((await token(app, { ...fields, code: codeA, code_verifier: pkce().verifier })).status).toBe(400);
    expect((await token(app, { ...fields, code: codeA, code_verifier: first.verifier })).status).toBe(400);

    // A code used twice: the key made the first time stops working
    const second = pkce();
    const b = await authorize(app, clientId, second.challenge);
    const codeB = await codeOf(await approve(app, b.requestId!, jane));
    const ok = await token(app, { ...fields, code: codeB, code_verifier: second.verifier });
    expect(ok.status).toBe(200);
    const revoked = async () =>
      (await query<{ revoked: boolean }>(db, "SELECT revoked_at IS NOT NULL AS revoked FROM api_keys"))[0]!.revoked;
    expect(await revoked()).toBe(false);
    const again = await token(app, { ...fields, code: codeB, code_verifier: second.verifier });
    expect(again).toMatchObject({ status: 400, body: { error: "invalid_grant" } });
    expect(await revoked()).toBe(true);
  });

  it("requires the authorization request's redirect_uri, and a well-formed code_verifier", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const clientId = await register(app, [REDIRECT, "https://assistant.example/other"]);
    const exchange = async (fields: Record<string, string>) => {
      const { verifier, challenge } = pkce();
      const { requestId } = await authorize(app, clientId, challenge);
      const code = await codeOf(await approve(app, requestId!, jane));
      return token(app, {
        grant_type: "authorization_code",
        client_id: clientId,
        code,
        code_verifier: verifier,
        ...fields,
      });
    };
    expect(await exchange({})).toMatchObject({ status: 400, body: { error: "invalid_request" } });
    const other = await exchange({ redirect_uri: "https://assistant.example/other" });
    expect(other).toMatchObject({ status: 400, body: { error: "invalid_grant" } });
    expect((await exchange({ redirect_uri: REDIRECT })).status).toBe(200);
    // A verifier of 43 to 128 unreserved characters
    for (const verifier of ["short", "x".repeat(129), `${"x".repeat(42)} `, `${"x".repeat(42)}/`]) {
      const res = await exchange({ redirect_uri: REDIRECT, code_verifier: verifier });
      expect(res, verifier).toMatchObject({ status: 400, body: { error: "invalid_request" } });
    }
  });

  it("refuses a code for another client, and other grant types", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const clientId = await register(app);
    const other = await register(app);
    const { verifier, challenge } = pkce();
    const { requestId } = await authorize(app, clientId, challenge);
    const code = await codeOf(await approve(app, requestId!, jane));
    const res = await token(app, {
      grant_type: "authorization_code",
      code,
      code_verifier: verifier,
      client_id: other,
      redirect_uri: REDIRECT,
    });
    expect(res).toMatchObject({ status: 400, body: { error: "invalid_grant" } });
    expect(
      (await token(app, { grant_type: "refresh_token", refresh_token: "x", client_id: clientId })).body,
    ).toMatchObject({
      error: "unsupported_grant_type",
    });
  });
});

describe("clients that registered themselves", () => {
  it("are deleted by the hourly sweep a week after registering, unless they got a key", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const unused = await register(app);
    const { clientId: used } = await connect(app, jane);
    const fresh = await register(app);
    await query(db, "UPDATE oauth_clients SET created = now() - interval '8 days' WHERE client_id <> $1", [fresh]);
    const clients = async () =>
      (await query<{ client_id: string }>(db, "SELECT client_id FROM oauth_clients ORDER BY client_id")).map(
        (c) => c.client_id,
      );
    const stop = sweepExpiredSessions(db, DEFAULT_LOGIN_LIMITS, () => {}, 10);
    await vi.waitFor(async () => expect(await clients()).not.toContain(unused));
    stop();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(await clients()).toEqual([fresh, used].sort());
  });
});

describe("known clients", () => {
  const R = { resource: `${BASE}/api`, redirect_uri: "http://127.0.0.1:53682/" };
  const R_CONFIRMATION = {
    message:
      'You are about to connect R to your AnnoTinder account using the "annotinderr" R package. You should only continue if you yourself initiated this using the official "annotinderr" R package.',
    checkbox: 'I am using the "annotinderr" R package',
  };

  it("connect the R package with its fixed id, on any loopback port, for an API key", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const { verifier, challenge } = pkce();
    const { requestId } = await authorize(app, "annotinder-r", challenge, R);
    expect(requestId).toBeTruthy();
    const info = (await (await requestInfo(requestId!, jane)).json()) as {
      client: Record<string, unknown>;
      confirmation: unknown;
    };
    expect(info.confirmation).toEqual(R_CONFIRMATION);
    expect(info.client).toMatchObject({
      clientId: "annotinder-r",
      name: "AnnoTinder R",
      known: { name: "AnnoTinder R", icon: "r", url: null },
      verifiedHost: null,
      redirectHost: "127.0.0.1:53682",
      loopback: true,
    });
    const code = await codeOf(await approve(app, requestId!, jane, { scopes: ["studies:read"], lifetimeDays: 30 }));
    const fields = { grant_type: "authorization_code", client_id: "annotinder-r", redirect_uri: R.redirect_uri };
    const tokens = await token(app, { ...fields, code, code_verifier: verifier });
    expect(tokens.status).toBe(200);
    // Other ports and loopback hosts work too
    for (const redirect_uri of ["http://127.0.0.1:8000/", "http://localhost:1410/", "http://[::1]:9999/"])
      expect((await authorize(app, "annotinder-python", challenge, { ...R, redirect_uri })).requestId).toBeTruthy();
  });

  it("refuse redirects off this computer, and the MCP endpoint", async () => {
    const { challenge } = pkce();
    for (const redirect_uri of [REDIRECT, "http://evil.example:8000/", "http://127.0.0.1:8000/other"]) {
      const refused = await authorize(app, "annotinder-r", challenge, { ...R, redirect_uri });
      expect(refused.res.status).toBe(400);
      expect(refused.location).toBe("");
    }
    const mcp = await authorize(app, "annotinder-r", challenge, { ...R, resource: `${BASE}/api/mcp` });
    const back = new URL(mcp.location);
    expect(back.origin).toBe("http://127.0.0.1:53682");
    expect(back.searchParams.get("error")).toBe("invalid_target");
    expect(back.searchParams.get("error_description")).toMatch(/API keys only/);
  });

  it("are never deleted by the hourly sweep", async () => {
    await authorize(app, "annotinder-r", pkce().challenge, R);
    const unused = await register(app);
    await query(db, "UPDATE oauth_clients SET created = now() - interval '8 days'");
    const clients = async () =>
      (await query<{ client_id: string }>(db, "SELECT client_id FROM oauth_clients")).map((c) => c.client_id);
    const stop = sweepExpiredSessions(db, DEFAULT_LOGIN_LIMITS, () => {}, 10);
    await vi.waitFor(async () => expect(await clients()).not.toContain(unused));
    stop();
    expect(await clients()).toEqual(["annotinder-r"]);
  });

  it("tell an application on this computer that registered itself", async () => {
    const clientId = await register(app, ["http://127.0.0.1/"]);
    const { requestId } = await authorize(app, clientId, pkce().challenge, R);
    const info = (await (await requestInfo(requestId!, await researcher(db, "jane@uni.nl"))).json()) as {
      client: Record<string, unknown>;
    };
    expect(info.client).toMatchObject({ known: null, verifiedHost: null, loopback: true });
  });
});

describe("confirming first", () => {
  const UNCONFIRMED = { scopes: ["studies:read"], lifetimeDays: 30, confirmed: undefined };
  const newClient = (called: string, key: string, goesTo: string) => ({
    message: `You are trying to connect to AnnoTinder using a new client, called ${called}. It asks for ${key}, which will be sent to ${goesTo}. You should only continue if you yourself initiated this.`,
    checkbox: "I started this connection myself",
  });

  /** The request's confirmation; allowing it without one is refused, with one allowed. */
  async function confirmationOf(requestId: string) {
    const jane = await researcher(db, "jane@uni.nl");
    const { confirmation } = (await (await requestInfo(requestId, jane)).json()) as { confirmation: unknown };
    const refused = await approve(app, requestId, jane, UNCONFIRMED);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ code: "confirmation_required" });
    expect((await approve(app, requestId, jane, { scopes: ["studies:read"], lifetimeDays: 30 })).status).toBe(200);
    return confirmation;
  }

  it("is asked for a known client, in its package's words", async () => {
    const R = { resource: `${BASE}/api`, redirect_uri: "http://127.0.0.1:53682/" };
    const { requestId } = await authorize(app, "annotinder-python", pkce().challenge, R);
    expect(await confirmationOf(requestId!)).toEqual({
      message:
        'You are about to connect Python to your AnnoTinder account using the "annotinder" Python package. You should only continue if you yourself initiated this using the official "annotinder" Python package.',
      checkbox: 'I am using the "annotinder" Python package',
    });
  });

  it("is asked for an AI assistant that registered itself, by the name it states", async () => {
    const { requestId } = await authorize(app, await register(app), pkce().challenge);
    expect(await confirmationOf(requestId!)).toEqual(
      newClient(
        '"Test assistant" (a name it gave itself; not verified)',
        "an MCP key (for an AI assistant)",
        '"assistant.example"',
      ),
    );
  });

  it("is asked for an application on this computer that registered itself, for an API key", async () => {
    const clientId = await register(app, ["http://127.0.0.1/"]);
    const api = { resource: `${BASE}/api`, redirect_uri: "http://127.0.0.1:8000/" };
    const { requestId } = await authorize(app, clientId, pkce().challenge, api);
    expect(await confirmationOf(requestId!)).toEqual(
      newClient('"Test assistant" (a name it gave itself; not verified)', "an API key", "your own computer"),
    );
  });

  it("is asked for a client metadata document, by its name", async () => {
    const clientId = "https://assistant.example/client.json";
    documents.set(clientId, { client_id: clientId, client_name: "Claude", redirect_uris: [REDIRECT] });
    const { requestId } = await authorize(app, clientId, pkce().challenge);
    expect(await confirmationOf(requestId!)).toEqual(
      newClient('"Claude", published by assistant.example', "an MCP key (for an AI assistant)", '"assistant.example"'),
    );
  });

  it("is not needed to deny", async () => {
    const { requestId } = await authorize(app, await register(app), pkce().challenge);
    const jane = await researcher(db, "jane@uni.nl");
    const denied = await app.request(`/api/oauth/requests/${requestId}/deny`, { method: "POST", headers: jane });
    expect(denied.status).toBe(200);
  });
});
