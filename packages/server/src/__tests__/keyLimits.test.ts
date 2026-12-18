import { beforeEach, describe, expect, it } from "vitest";
import type { ApiScope } from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { createApp } from "../app.js";
import { createApiKey, ensureUser } from "../shared/accounts.js";
import { emptyDb, query } from "./testDb.js";
import { appWithDocuments, connect, createStudy, researcher } from "./oauthFlow.js";

// What keys may do (docs/security.md "Keys"): editing a key's scopes and
// studies, keys limited to studies, a study's limit on API keys' scopes, and its
// AI policy (what MCP keys may do in it).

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
/** A study whose sensitive actions need a recent login. */
const STEP_UP = { security: { stepUp: true, secondFactor: false } };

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
      expect(await refused.json()).toMatchObject({ code: "reconnect_required" });
    }
  });
});

describe("a key limited to studies", () => {
  it("reaches only its studies, as a stranger to the others; with studies:create also the ones it creates", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const mine = await createStudy(app, jane, "Mine");
    const other = await createStudy(app, jane, "Other");
    const key = await apiKey("jane@uni.nl", ["studies:read", "studies:write"], [mine]);
    const headers = bearer(key.key);
    const listed = async (h: Record<string, string>) =>
      ((await (await app.request("/api/study", { headers: h })).json()) as { studies: { id: number }[] }).studies.map(
        (s) => s.id,
      );
    expect(await listed(headers)).toEqual([mine]);
    expect((await app.request(`/api/study/${mine}`, { headers })).status).toBe(200);
    expect((await app.request(`/api/study/${other}`, { headers })).status).toBe(404);
    expect((await app.request(`/api/study/${other}/overview`, { headers })).status).toBe(404);
    // Without studies:create: no new studies
    const refused = await app.request("/api/study", json(headers, "POST", { name: "New" }));
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "insufficient_scope" });

    // With it: new studies, which the key then reaches (and only those besides its own)
    const creator = await apiKey("jane@uni.nl", ["studies:read", "studies:create", "studies:write"], [mine]);
    const made: number[] = [];
    for (const [path, body] of [
      ["/api/study", { name: "New", kind: "crowd" }],
      ["/api/study/from-example", { example: "swipe-sentiment" }],
    ] as const) {
      const res = await app.request(path, json(bearer(creator.key), "POST", body));
      expect(res.status, await res.clone().text()).toBe(201);
      made.push(((await res.json()) as { id: number }).id);
    }
    // Newest first
    expect(await listed(bearer(creator.key))).toEqual([mine, ...made].reverse());
    expect(await query(db, "SELECT study_ids FROM api_keys WHERE id = $1", [creator.id])).toEqual([
      { study_ids: [mine, ...made] },
    ]);
    // A new study's AI policy, whoever made it: design and manage
    const settings = await (await app.request(`/api/study/${made[0]}/key-settings`, { headers: jane })).json();
    expect(settings).toMatchObject({ ai: { level: "design", data: [] }, aiConsents: [] });
  });

  it("creates a study from a recipe, deploying it only with studies:deploy", async () => {
    await researcher(db, "jane@uni.nl");
    const creator = bearer((await apiKey("jane@uni.nl", ["studies:read", "studies:create"])).key);
    const recipe = { name: "R", kind: "crowd", design: { items: [] }, deploy: true };
    const res = await app.request("/api/study/from-recipe", json(creator, "POST", recipe));
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({
      code: "insufficient_scope",
      error: expect.stringContaining("studies:deploy"),
    });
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

  it("an AI assistant gets one on the consent page", async () => {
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
    expect((await app.request(`/api/study/${studyId}/annotations`, { headers })).status).toBe(200);
    const put = await putKeySettings(jane, studyId, { keyScopes: ["studies:read"] });
    expect(await put.json()).toEqual({
      keyScopes: ["studies:read"],
      ai: { level: "design", data: [] },
      aiConsents: [],
    });
    const refused = await app.request(`/api/study/${studyId}/annotations`, { headers });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "insufficient_scope" });
    expect((await app.request(`/api/study/${studyId}`, { headers })).status).toBe(200);
    // Without studies:read keys don't see the study in the list either
    await putKeySettings(jane, studyId, { keyScopes: [] });
    expect(await (await app.request("/api/study", { headers })).json()).toMatchObject({ studies: [] });
    // The web session isn't limited
    expect((await app.request(`/api/study/${studyId}/annotations`, { headers: jane })).status).toBe(200);
    expect(await events("key_scopes_changed")).toHaveLength(2);
  });

  it("letting API keys do more needs a recent login in a study that asks for one; less does not", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane, "Pilot", STEP_UP);
    const stale = await researcher(db, "jane@uni.nl", { stale: true });
    expect((await putKeySettings(stale, studyId, { keyScopes: ["studies:read"] })).status).toBe(200);
    const more = await putKeySettings(stale, studyId, { keyScopes: ["studies:read", "results:read"] });
    expect(more.status).toBe(403);
    expect(await more.json()).toMatchObject({ code: "step_up_required" });
    expect((await putKeySettings(jane, studyId, { keyScopes: ["studies:read", "results:read"] })).status).toBe(200);
    expect(await events("key_scopes_changed")).toHaveLength(2);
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

describe("a study's AI policy", () => {
  it("starts at designing and managing; deploying and each kind of data need a statement and what the study asks", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane, "Pilot", STEP_UP);
    const settings = async () => (await app.request(`/api/study/${studyId}/key-settings`, { headers: jane })).json();
    expect(await settings()).toEqual({
      keyScopes: ["studies:read", "studies:write", "studies:deploy", "units:read", "results:read", "coders:details"],
      ai: { level: "design", data: [] },
      aiConsents: [],
    });

    // Reading answers: not without its statement, nor with a stale login
    const answers = { ai: { level: "design", data: ["results"] } };
    const unconfirmed = await putKeySettings(jane, studyId, answers);
    expect(unconfirmed.status).toBe(400);
    expect(await unconfirmed.json()).toMatchObject({ code: "statement_required" });
    const stale = await researcher(db, "jane@uni.nl", { stale: true });
    const old = await putKeySettings(stale, studyId, { ...answers, confirmed: ["results"] });
    expect(await old.json()).toMatchObject({ code: "step_up_required" });
    const allowed = await putKeySettings(jane, studyId, { ...answers, confirmed: ["results"] });
    expect(allowed.status, await allowed.clone().text()).toBe(200);
    expect(await allowed.json()).toMatchObject({
      ai: { level: "design", data: ["results"] },
      aiConsents: [{ setting: "results", by: "jane@uni.nl", at: expect.any(String) }],
    });
    expect(await events("ai_access_allowed")).toEqual([
      { details: { studyId, setting: "results", statement: expect.stringContaining("Open-text answers can quote") } },
    ]);

    // The data settings are independent: unit data without answers, deploying without either
    const units = await putKeySettings(jane, studyId, {
      ai: { level: "deploy", data: ["units"] },
      confirmed: ["deploy", "units"],
    });
    expect(await units.json()).toMatchObject({
      ai: { level: "deploy", data: ["units"] },
      aiConsents: [
        { setting: "deploy", by: "jane@uni.nl" },
        { setting: "units", by: "jane@uni.nl" },
      ],
    });
    expect(await query(db, "SELECT ai_level, ai_data FROM studies")).toEqual([
      { ai_level: "deploy", ai_data: ["units"] },
    ]);
    // Turning a setting off needs no statement or second factor
    expect((await putKeySettings(stale, studyId, { ai: { level: "deploy", data: [] } })).status).toBe(200);

    // Data only with AI allowed; "No AI" ends everything, consents too
    expect((await putKeySettings(jane, studyId, { ai: { level: "none", data: ["units"] } })).status).toBe(400);
    const none = await putKeySettings(jane, studyId, { ai: { level: "none", data: [] } });
    expect(await none.json()).toMatchObject({ ai: { level: "none", data: [] }, aiConsents: [] });
    expect(await query(db, "SELECT count(*)::int AS n FROM study_ai_consents")).toEqual([{ n: 0 }]);
    expect((await events("ai_access_withdrawn")).map((e) => e.details.setting)).toEqual([
      "results",
      "units",
      "deploy",
      "design",
    ]);
  });

  it("limits MCP keys, and API keys only the study's limit on keys", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane);
    const { key } = await connect(app, jane, ["studies:read", "studies:write"]);
    const listStudies = async () => {
      const res = await app.request("/api/mcp", {
        method: "POST",
        headers: { ...bearer(key), accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_studies" } }),
      });
      const { result } = (await res.json()) as { result: { structuredContent: { studies: { id: number }[] } } };
      return result.structuredContent.studies.map((s) => s.id);
    };
    const script = bearer((await apiKey("jane@uni.nl", ["studies:read"])).key);
    expect(await listStudies()).toEqual([studyId]);
    // The limit on (API) keys doesn't limit the assistant
    await putKeySettings(jane, studyId, { keyScopes: [] });
    expect(await listStudies()).toEqual([studyId]);
    expect((await app.request(`/api/study/${studyId}`, { headers: script })).status).toBe(403);
    // No AI: the assistant doesn't see the study; the API key's limit is its own
    await putKeySettings(jane, studyId, { keyScopes: ["studies:read"], ai: { level: "none", data: [] } });
    expect(await listStudies()).toEqual([]);
    expect((await app.request(`/api/study/${studyId}`, { headers: script })).status).toBe(200);
  });
});

describe("naming coders by their address", () => {
  it("is for a key only with coders:details: the coder set would tell which coder has an address", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane, "Team", { kind: "team" });
    const units = [{ externalId: "u0", data: { text: "One", who: "anna@uni.nl" } }];
    expect((await app.request(`/api/study/${studyId}/units`, json(jane, "POST", { units }))).status).toBe(201);
    const added = await app.request(
      `/api/study/${studyId}/coders`,
      json(jane, "POST", { coders: [{ email: "anna@uni.nl" }] }),
    );
    const [anna] = ((await added.json()) as { coders: { coder: string }[] }).coders;
    const work: ApiScope[] = ["studies:read", "studies:write", "units:read"];
    const plain = bearer((await apiKey("jane@uni.nl", work)).key);
    const detailed = bearer((await apiKey("jane@uni.nl", [...work, "results:read", "coders:details"])).key);

    const rows = [{ id: "u0", email: "anna@uni.nl" }];
    const importAs = (headers: Record<string, string>) =>
      app.request(`/api/study/${studyId}/coders/assignments`, json(headers, "POST", { rows }));
    const refused = await importAs(plain);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "insufficient_scope" });
    expect((await importAs(detailed)).status).toBe(204);

    const fromColumn = (headers: Record<string, string>) =>
      app.request(`/api/study/${studyId}/sets/coder_set/from-column`, json(headers, "POST", { column: "who" }));
    const unknown = await fromColumn(plain);
    expect(unknown.status).toBe(400);
    expect(await unknown.json()).toMatchObject({ code: "unknown_coders", coders: ["anna@uni.nl"] });
    const named = await fromColumn(detailed);
    expect(named.status, await named.clone().text()).toBe(200);
    expect(await named.json()).toMatchObject({ sets: [{ name: anna!.coder }] });

    const uploadAs = (headers: Record<string, string>) =>
      app.request(
        `/api/study/${studyId}/units`,
        json(headers, "POST", {
          overwrite: true,
          units: [{ externalId: "u0", data: { text: "One" }, sets: { coder_set: { "anna@uni.nl": null } } }],
        }),
      );
    expect(await (await uploadAs(plain)).json()).toMatchObject({ code: "unknown_coders", coders: ["anna@uni.nl"] });
    expect((await uploadAs(detailed)).status).toBe(201);

    // A claim link names who joins as the coder
    const claimLinkAs = (headers: Record<string, string>) =>
      app.request(`/api/study/${studyId}/coders/${anna!.coder}/claim-link`, json(headers, "POST", {}));
    expect(await (await claimLinkAs(plain)).json()).toMatchObject({ code: "insufficient_scope" });
    expect((await claimLinkAs(detailed)).status).toBe(200);
  });
});

describe("the Coders setup through a key", () => {
  it("is a draft: studies:write sets the participant id and self sign-up; the live return links need studies:deploy", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const crowd = await createStudy(app, jane, "Crowd");
    const team = await createStudy(app, jane, "Team", { kind: "team" });
    const writer = bearer((await apiKey("jane@uni.nl", ["studies:read", "studies:write"])).key);
    const put = (id: number, body: object) => app.request(`/api/study/${id}`, json(writer, "PUT", body));
    expect((await put(crowd, { name: "Crowd", participantParam: { param: "pid" } })).status).toBe(200);
    expect((await put(team, { name: "Team", selfSignUp: { emailDomain: null } })).status).toBe(200);
    const links = await put(crowd, { name: "Crowd", redirectUrls: { done: "https://panel.example/done" } });
    expect(links.status).toBe(403);
    expect(await links.json()).toMatchObject({ code: "insufficient_scope" });
  });
});
