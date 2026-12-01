import { beforeEach, describe, expect, it } from "vitest";
import type { ApiScope } from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { createApp } from "../app.js";
import { createApiKey, ensureUser } from "../shared/accounts.js";
import { emptyDb, query } from "./testDb.js";
import { appWithDocuments, connect, createStudy, researcher } from "./oauthFlow.js";

// What keys may do (docs/security.md "Keys"): editing a key's scopes and
// studies, keys limited to studies, a study's limit on keys' scopes, and AI
// access to a study's data (results:read for MCP keys).

let db: Db;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  db = await emptyDb();
  app = appWithDocuments(db, new Map());
});

const json = (headers: Record<string, string>, method: string, body: unknown) => ({
  method,
  headers,
  body: JSON.stringify(body),
});
const bearer = (key: string) => ({ authorization: `Bearer ${key}`, "content-type": "application/json" });

/** An API key (made by hand) of a user. */
async function apiKey(email: string, scopes: ApiScope[], studies?: number[]) {
  return createApiKey(db, (await ensureUser(db, email)).id, { label: "script", scopes, studies });
}

const editKey = (headers: Record<string, string>, id: number, body: unknown) =>
  app.request(`/api/me/keys/${id}`, json(headers, "PATCH", body));

const putKeySettings = (headers: Record<string, string>, studyId: number, body: unknown) =>
  app.request(`/api/study/${studyId}/key-settings`, json(headers, "PUT", body));

const events = async (event: string) =>
  query<{ details: Record<string, unknown> }>(db, "SELECT details FROM security_log WHERE event = $1 ORDER BY id", [
    event,
  ]);

describe("editing a key", () => {
  it("adds and removes an API key's scopes; adding needs a recent second factor", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const key = await apiKey("jane@uni.nl", ["studies:read"]);
    const added = await editKey(jane, key.id, { scopes: ["studies:read", "results:read"] });
    expect(added.status, await added.clone().text()).toBe(200);
    expect(await added.json()).toMatchObject({ scopes: ["studies:read", "results:read"], studies: null });
    // Coders' personal data only with results:read
    expect((await editKey(jane, key.id, { scopes: ["studies:read", "coders:details"] })).status).toBe(400);

    const stale = await researcher(db, "jane@uni.nl", { stale: true });
    expect((await editKey(stale, key.id, { scopes: ["studies:read"] })).status).toBe(200);
    const more = await editKey(stale, key.id, { scopes: ["studies:read", "studies:write"] });
    expect(more.status).toBe(403);
    expect(await more.json()).toMatchObject({ code: "step_up_required" });
    expect(await events("api_key_changed")).toEqual([
      {
        details: expect.objectContaining({
          keyId: key.id,
          scopes: ["studies:read", "results:read"],
          before: { scopes: ["studies:read"], studies: null },
        }),
      },
      { details: expect.objectContaining({ scopes: ["studies:read"] }) },
    ]);
  });

  it("only by its owner, in a web session, while it works", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const key = await apiKey("jane@uni.nl", ["studies:read"]);
    const byKey = await editKey(bearer(key.key), key.id, { scopes: ["studies:read"] });
    expect(await byKey.json()).toMatchObject({ code: "not_with_api_key" });
    const bob = await researcher(db, "bob@uni.nl");
    expect((await editKey(bob, key.id, { scopes: ["studies:read"] })).status).toBe(404);
    await app.request(`/api/me/keys/${key.id}/revoke`, { method: "POST", headers: jane });
    const revoked = await editKey(jane, key.id, { scopes: ["studies:read"] });
    expect(revoked.status).toBe(409);
    expect(await revoked.json()).toMatchObject({ code: "key_inactive" });
  });

  it("an MCP key only loses scopes and studies: more needs a new consent", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane);
    await connect(app, jane, ["studies:read", "studies:write"]);
    const [{ id }] = await query<{ id: number }>(db, "SELECT id FROM api_keys WHERE client_id IS NOT NULL");
    const fewer = await editKey(jane, id!, { scopes: ["studies:read"], studies: [studyId] });
    expect(fewer.status, await fewer.clone().text()).toBe(200);
    expect(await fewer.json()).toMatchObject({ scopes: ["studies:read"], studies: [studyId] });
    for (const widen of [{ scopes: ["studies:read", "studies:write"] }, { studies: null }]) {
      const refused = await editKey(jane, id!, widen);
      expect(refused.status).toBe(403);
      expect(await refused.json()).toMatchObject({ code: "mcp_key_widen" });
    }
  });
});

describe("a key limited to studies", () => {
  it("reaches only its studies, as a stranger to the others, and creates none", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const mine = await createStudy(app, jane, "Mine");
    const other = await createStudy(app, jane, "Other");
    const key = await apiKey("jane@uni.nl", ["studies:read", "studies:write"], [mine]);
    const headers = bearer(key.key);
    const list = (await (await app.request("/api/study", { headers })).json()) as { studies: { id: number }[] };
    expect(list.studies.map((s) => s.id)).toEqual([mine]);
    expect((await app.request(`/api/study/${mine}`, { headers })).status).toBe(200);
    expect((await app.request(`/api/study/${other}`, { headers })).status).toBe(404);
    expect((await app.request(`/api/study/${other}/overview`, { headers })).status).toBe(404);
    for (const [path, body] of [
      ["/api/study", { name: "New" }],
      ["/api/study/from-example", { example: "swipe-sentiment" }],
    ] as const) {
      const made = await app.request(path, json(headers, "POST", body));
      expect(made.status).toBe(403);
      expect(await made.json()).toMatchObject({ code: "key_limited_to_studies" });
    }
  });

  it("is set when the key is made, only to studies the user has a role in", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const mine = await createStudy(app, jane);
    const bob = await researcher(db, "bob@uni.nl");
    const bobs = await createStudy(app, bob);
    const body = { label: "R", scopes: ["studies:read"], expiresInDays: 30 };
    const refused = await app.request("/api/me/keys", json(jane, "POST", { ...body, studies: [mine, bobs] }));
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ code: "unknown_study" });
    const made = await app.request("/api/me/keys", json(jane, "POST", { ...body, studies: [mine] }));
    expect(await made.json()).toMatchObject({ studies: [mine] });
    // The study's ADMIN sees it among the keys that reach the study
    const reaching = (await (await app.request(`/api/study/${mine}/keys`, { headers: jane })).json()) as unknown[];
    expect(reaching).toEqual([expect.objectContaining({ label: "R", studies: [mine] })]);
  });

  it("an AI application gets one on the consent page", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const mine = await createStudy(app, jane, "Mine");
    await createStudy(app, jane, "Other");
    const { key } = await connect(app, jane, ["studies:read"], [mine]);
    expect(await query(db, "SELECT study_ids FROM api_keys WHERE client_id IS NOT NULL")).toEqual([
      { study_ids: [mine] },
    ]);
    const res = await app.request("/api/mcp", {
      method: "POST",
      headers: { ...bearer(key), accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_studies" } }),
    });
    const { result } = (await res.json()) as { result: { structuredContent: { studies: { id: number }[] } } };
    expect(result.structuredContent.studies.map((s) => s.id)).toEqual([mine]);
  });
});

describe("a study's limit on keys", () => {
  it("narrows what keys may do in the study, whatever their scopes", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane);
    const headers = bearer((await apiKey("jane@uni.nl", ["studies:read", "results:read"])).key);
    expect((await app.request(`/api/study/${studyId}/sets`, { headers })).status).toBe(200);
    const put = await putKeySettings(jane, studyId, { keyScopes: ["studies:read"] });
    expect(await put.json()).toEqual({ keyScopes: ["studies:read"], aiResults: null });
    const refused = await app.request(`/api/study/${studyId}/sets`, { headers });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "insufficient_scope" });
    expect((await app.request(`/api/study/${studyId}`, { headers })).status).toBe(200);
    // Without studies:read keys don't see the study in the list either
    await putKeySettings(jane, studyId, { keyScopes: [] });
    expect(await (await app.request("/api/study", { headers })).json()).toMatchObject({ studies: [] });
    // The web session isn't limited
    expect((await app.request(`/api/study/${studyId}/sets`, { headers: jane })).status).toBe(200);
    expect(await events("study_key_scopes_changed")).toHaveLength(2);
  });

  it("is set by the study's ADMINs, in a web session", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane);
    const bob = await researcher(db, "bob@uni.nl");
    await app.request(
      `/api/study/${studyId}/users`,
      json(jane, "PUT", {
        users: [
          { email: "jane@uni.nl", role: "ADMIN" },
          { email: "bob@uni.nl", role: "WRITE" },
        ],
      }),
    );
    expect((await putKeySettings(bob, studyId, { keyScopes: [] })).status).toBe(403);
    const adminKey = (await apiKey("jane@uni.nl", ["studies:read", "studies:write"])).key;
    const byKey = await putKeySettings(bearer(adminKey), studyId, { keyScopes: [] });
    expect(await byKey.json()).toMatchObject({ code: "not_with_api_key" });
  });
});

describe("AI access to a study's data", () => {
  it("is allowed by an ADMIN confirming the statement, recorded with who and when, and turned off again", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane);
    expect((await putKeySettings(jane, studyId, { aiResults: true })).status).toBe(400);
    const allowed = await putKeySettings(jane, studyId, { aiResults: true, confirmed: true });
    expect(await allowed.json()).toMatchObject({ aiResults: { by: "jane@uni.nl", at: expect.any(String) } });
    expect(await events("ai_results_allowed")).toEqual([
      { details: { studyId, statement: expect.stringContaining("suitable to be seen by an AI assistant") } },
    ]);
    const off = await putKeySettings(jane, studyId, { aiResults: false });
    expect(await off.json()).toMatchObject({ aiResults: null });
    expect(await query(db, "SELECT ai_results_consent_by FROM studies")).toEqual([{ ai_results_consent_by: null }]);
    expect(await events("ai_results_disallowed")).toEqual([{ details: { studyId } }]);
  });

  it("lets an MCP key with results:read read the data only while it is allowed", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane);
    const { key } = await connect(app, jane, ["studies:read", "results:read"]);
    const listCoders = async () => {
      const res = await app.request("/api/mcp", {
        method: "POST",
        headers: { ...bearer(key), accept: "application/json, text/event-stream" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "list_coders", arguments: { studyId } },
        }),
      });
      return ((await res.json()) as { result: { isError?: boolean; content: { text: string }[] } }).result;
    };
    expect(await listCoders()).toMatchObject({ isError: true });
    await putKeySettings(jane, studyId, { aiResults: true, confirmed: true });
    expect((await listCoders()).isError).toBeFalsy();
    // Within the study's limit on keys too
    await putKeySettings(jane, studyId, { keyScopes: ["studies:read"] });
    expect(await listCoders()).toMatchObject({ isError: true });
  });
});
