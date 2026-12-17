import { beforeEach, describe, expect, it } from "vitest";
import {
  API_SCOPES,
  researcherEndpoints,
  type ApiScope,
  type CoderProgress,
  type ResearcherEndpointName,
} from "@annotinder/contracts";
import type { z } from "zod";
import type { Db } from "../db/index.js";
import { createApp } from "../app.js";
import { createSession } from "../shared/sessions.js";
import { createApiKey, ensureUser, setServerRole } from "../shared/accounts.js";
import { emptyDb, query } from "./testDb.js";

// The researcher API the way a script (R, Python) or another system uses it:
// an API key, the endpoint registry from the contracts, and every response
// checked against its contract schema.

let db: Db;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  db = await emptyDb();
  app = createApp(db); // no development auth: keys only
});

async function keyFor(email: string): Promise<string> {
  // Researchers: they create studies in these tests.
  const user = await ensureUser(db, email);
  await setServerRole(db, user.id, "researcher");
  return (await createApiKey(db, user.id, { label: "test" })).key;
}

/**
 * A web session with a recent second factor (as after a step-up login), as
 * a credential for `call`: sensitive actions need one (researcher/auth.ts).
 */
async function sessionFor(email: string): Promise<string> {
  const user = await ensureUser(db, email);
  return `session ${await createSession(db, user.id, { mfa: true, authTime: new Date(), issuer: "https://idp.test" })}`;
}

type Endpoint = (typeof researcherEndpoints)[ResearcherEndpointName];

/**
 * Calls an endpoint by name, as a client generated from the contracts
 * would: path params filled in, the body as JSON. Returns the status and,
 * for a 2xx with a response schema, the body parsed by that schema.
 */
async function call<N extends ResearcherEndpointName>(
  key: string | null,
  name: N,
  params: Record<string, string | number> = {},
  body?: unknown,
  query = "",
): Promise<{ status: number; data: z.output<(typeof researcherEndpoints)[N]["response"]> }> {
  const endpoint: Endpoint = researcherEndpoints[name];
  const path = endpoint.path.replace(/:(\w+)/g, (_, p: string) => String(params[p]));
  const res = await app.request(`/api${path}${query}`, {
    method: endpoint.method,
    headers: {
      "content-type": "application/json",
      ...(key?.startsWith("session ")
        ? { cookie: `annotinder_session=${key.slice(8)}`, "x-annotinder": "1" }
        : key
          ? { authorization: `Bearer ${key}` }
          : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const data = res.ok && text ? endpoint.response.parse(JSON.parse(text)) : undefined;
  return { status: res.status, data: data as z.output<(typeof researcherEndpoints)[N]["response"]> };
}

const question = (name: string) => ({
  type: "question",
  name,
  variable: { type: "nominal", question: "?", options: [{ value: "yes" }, { value: "no" }] },
});

/** A study with two units and a one-question loop, deployed; returns its id. */
async function setUpStudy(
  key: string,
): Promise<{ studyId: number; publicId: string; unitIds: number[]; linkSecret: string }> {
  const study = (await call(key, "createStudy", {}, { kind: "crowd", name: "From R" })).data;
  const units = (
    await call(
      key,
      "createUnits",
      { studyId: study.id },
      {
        units: [
          { externalId: "a", data: { text: "one" } },
          { externalId: "b", data: { text: "two" } },
        ],
      },
    )
  ).data;
  const codebook = (
    await call(
      key,
      "createDesignVersion",
      { studyId: study.id },
      {
        items: [
          {
            type: "unit_loop",
            id: "loop_1",
            label: "loop",
            units: {},
            children: [{ type: "layout", template: "" }, question("q")],
          },
        ],
      },
    )
  ).data;
  expect((await call(key, "putDeployment", { studyId: study.id }, { designVersionId: codebook.id })).status).toBe(200);
  // Deploying made the study's link
  const [link] = (await call(key, "listLinks", { studyId: study.id })).data.links;
  return { studyId: study.id, publicId: study.publicId, unitIds: units.map((u) => u.id), linkSecret: link.secret };
}

/** A coder (own session cookie) who codes every unit of the loop with `answer`. */
async function code(publicId: string, linkSecret: string, answer: string): Promise<void> {
  let cookie = "";
  const send = async (path: string, init: RequestInit = {}) => {
    const res = await app.request(`/api/d/${publicId}${path}`, {
      ...init,
      headers: { "content-type": "application/json", "x-annotinder": "1", "x-link-secret": linkSecret, cookie },
    });
    const [set] = res.headers.getSetCookie();
    if (set) cookie = set.split(";")[0];
    return res;
  };
  for (;;) {
    const unit = ((await (await send("/loop/loop_1/next")).json()) as { units: { id: number }[] }).units[0];
    if (!unit) return;
    const variables = { q: { done: true, values: [{ value: answer }] } };
    expect(
      (
        await send("/variables/unit", {
          method: "POST",
          body: JSON.stringify({ unitId: unit.id, loop: "loop_1", variables }),
        })
      ).status,
    ).toBe(200);
  }
}

describe("authentication", () => {
  it("needs an API key; development headers only work when enabled", async () => {
    expect((await call(null, "getMe")).status).toBe(401);
    expect((await call("atk_wrong", "getMe")).status).toBe(401);
    const res = await app.request("/api/study", { headers: { "x-dev-role": "ADMIN" } });
    expect(res.status).toBe(401);

    const key = await keyFor("Researcher@Uni.nl");
    expect((await call(key, "getMe")).data).toMatchObject({
      email: "researcher@uni.nl",
      role: "researcher",
      researcherRequest: null,
    });
  });

  it("manages a researcher's own keys; a revoked key stops working", async () => {
    const key = await keyFor("r@uni.nl");
    // Keys are made and revoked in a web session with a recent second factor, never with a key
    expect(
      (await call(key, "createApiKey", {}, { label: "laptop", scopes: [...API_SCOPES], expiresInDays: null })).status,
    ).toBe(403);
    const session = await sessionFor("r@uni.nl");
    const created = await call(
      session,
      "createApiKey",
      {},
      { label: "laptop", scopes: [...API_SCOPES], expiresInDays: null },
    );
    expect(created.status).toBe(201);
    const second = created.data.key;
    expect(second).toMatch(/^atk_/);
    expect(created.data.prefix).toBe(second.slice(0, created.data.prefix.length));

    expect((await call(second, "getMe")).status).toBe(200);
    // Listed in a web session only, as the login sessions
    expect((await call(second, "listApiKeys")).status).toBe(403);
    const listed = (await call(session, "listApiKeys")).data;
    expect(listed.map((k) => k.label)).toEqual(["test", "laptop"]);
    expect(JSON.stringify(listed)).not.toContain(second); // never the key itself
    expect(listed[1].lastUsed).not.toBeNull(); // used above

    expect((await call(key, "revokeApiKey", { id: created.data.id })).status).toBe(403);
    expect((await call(session, "revokeApiKey", { id: created.data.id })).data.revokedAt).not.toBeNull();
    expect((await call(second, "getMe")).status).toBe(401);
    expect((await call(key, "getMe")).status).toBe(200);
    // Not someone else's key
    await keyFor("other@uni.nl");
    expect((await call(await sessionFor("other@uni.nl"), "revokeApiKey", { id: listed[0].id })).status).toBe(404);
    // Keys made and revoked are in the user's security log
    expect(await query(db, "SELECT event, details FROM security_log ORDER BY id")).toEqual([
      {
        event: "api_key_created",
        details: { keyId: created.data.id, label: "laptop", scopes: [...API_SCOPES], studies: null, expiresAt: null },
      },
      { event: "api_key_revoked", details: { keyId: created.data.id, label: "laptop" } },
    ]);
  });

  it("limits a key to its scopes, on top of the user's role in the study", async () => {
    const owner = await keyFor("r@uni.nl");
    const study = (await call(owner, "createStudy", {}, { kind: "crowd", name: "Scoped" })).data;
    const user = await ensureUser(db, "r@uni.nl");
    const reader = (await createApiKey(db, user.id, { label: "read", scopes: ["studies:read"] })).key;
    const id = { studyId: study.id };
    // Studies, overview, design and unit fields
    expect((await call(reader, "listStudies")).status).toBe(200);
    expect((await call(reader, "getOverview", id)).status).toBe(200);
    expect((await call(reader, "listDesignVersions", id)).status).toBe(200);
    expect((await call(reader, "getUnitFields", id)).status).toBe(200);
    expect((await call(reader, "listUnits", id)).status).toBe(200); // ids and hashes, no data
    // Coders by id and pseudo-ID, sets, and results metadata too
    for (const path of ["coders", "sets", "results/answers", "results/coders", "sessions"]) {
      const res = await app.request(`/api/study/${study.id}/${path}`, {
        headers: { authorization: `Bearer ${reader}` },
      });
      expect([path, res.status]).toEqual([path, 200]);
    }
    // Not unit texts, links or answers
    const lacks = async (method: string, path: string, scope: string) => {
      const res = await app.request(`/api${path}`, {
        method,
        headers: { authorization: `Bearer ${reader}`, "content-type": "application/json" },
        body: method === "GET" ? undefined : "{}",
      });
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ code: "insufficient_scope", error: expect.stringContaining(scope) });
    };
    const base = `/study/${study.id}`;
    for (const path of ["units/page", "unit-versions"]) await lacks("GET", `${base}/${path}`, "units:read");
    for (const path of ["links", "annotations"]) await lacks("GET", `${base}/${path}`, "results:read");
    // Nor writing or deploying
    await lacks("POST", "/study", "studies:create");
    await lacks("PUT", `${base}/units/fields`, "studies:write");
    await lacks("PUT", `${base}/deployment`, "studies:deploy");
    // A key with every scope (as keys from before scopes) reads all of it
    expect((await call(owner, "listUnits", id)).status).toBe(200);
  });

  it("previews (the study's units) only with units:read, and sets redirect URLs only with studies:deploy", async () => {
    const owner = await keyFor("r@uni.nl");
    const study = (await call(owner, "createStudy", {}, { kind: "crowd", name: "Scoped" })).data;
    const user = await ensureUser(db, "r@uni.nl");
    const writer = (await createApiKey(db, user.id, { label: "w", scopes: ["studies:read", "studies:write"] })).key;
    const id = { studyId: study.id };
    expect((await call(writer, "createPreview", id)).status).toBe(403);
    expect((await call(owner, "createPreview", id)).status).toBe(200);
    // Sets made from the units' data: their names and order would tell it
    const units = [{ externalId: "u1", data: { topic: "A secret topic" } }];
    expect((await call(owner, "createUnits", id, { units })).status).toBe(201);
    const fromColumn = { ...id, group: "topic_set" };
    expect((await call(writer, "putSetGroupFromColumn", fromColumn, { column: "topic" })).status).toBe(403);
    expect((await call(owner, "putSetGroupFromColumn", fromColumn, { column: "topic" })).status).toBe(200);
    const divide = {
      units: { from: "filter", filter: [{ field: "topic", op: "contains", value: "secret" }] },
      sets: ["a"],
    };
    expect((await call(writer, "divideUnits", { ...id, group: "part_set" }, divide)).status).toBe(403);
    expect((await call(owner, "divideUnits", { ...id, group: "part_set" }, divide)).status).toBe(200);
    // Redirect URLs carry coders' $session values: as deploying
    const redirect = {
      name: "Scoped",
      redirectUrls: { complete: "https://panel.example/done?id=$session.participant_id" },
    };
    expect((await call(writer, "updateStudy", { id: study.id }, { name: "Renamed" })).status).toBe(200);
    expect((await call(writer, "updateStudy", { id: study.id }, redirect)).status).toBe(403);
    expect((await call(owner, "updateStudy", { id: study.id }, redirect)).status).toBe(200);
  });

  it("manages access in a web session only: a study's users, the user's keys, asking for a role", async () => {
    const owner = await keyFor("r@uni.nl");
    const study = (await call(owner, "createStudy", {}, { kind: "crowd", name: "Team" })).data;
    const users = {
      users: [
        { email: "r@uni.nl", role: "WRITE" },
        { email: "other@uni.nl", role: "ADMIN" },
      ],
    };
    const refused = await call(owner, "putStudyUsers", { id: study.id }, users);
    expect(refused.status).toBe(403);
    expect(await query(db, "SELECT count(*)::int AS n FROM roles WHERE study_id = $1", [study.id])).toEqual([{ n: 1 }]);
    expect((await call(owner, "listApiKeys")).status).toBe(403);
    expect((await call(owner, "requestResearcher", {}, { message: "please" })).status).toBe(403);
    const session = await sessionFor("r@uni.nl");
    const both = {
      users: [
        { email: "r@uni.nl", role: "ADMIN" },
        { email: "other@uni.nl", role: "READ" },
      ],
    };
    expect((await call(session, "putStudyUsers", { id: study.id }, both)).status).toBe(204);
  });

  it("shows coders' personal data to a key only with coders:details", async () => {
    const owner = await keyFor("r@uni.nl");
    const study = (await call(owner, "createStudy", {}, { kind: "team", name: "Details" })).data;
    const user = await ensureUser(db, "r@uni.nl");
    const results = (await createApiKey(db, user.id, { label: "r", scopes: ["studies:read", "results:read"] })).key;
    const as = (key: string, path: string, init: RequestInit = {}) =>
      app.request(`/api/study/${study.id}${path}`, {
        ...init,
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      });
    expect(
      (await as(owner, "/coders", { method: "POST", body: JSON.stringify({ coders: [{ email: "anna@uni.nl" }] }) }))
        .status,
    ).toBe(201);
    // By id and pseudo-ID only
    const plain = (await (await as(results, "/coders")).json()) as { coders: Record<string, unknown>[] };
    expect(plain.coders).toHaveLength(1);
    expect(plain.coders[0]).not.toHaveProperty("email");
    const refused = await as(results, "/coders?details=true");
    expect(refused.status).toBe(403);
    const search = { method: "POST", body: JSON.stringify({ participantIds: ["P1"] }) };
    expect((await as(results, "/coders/deletions/search", search)).status).toBe(403);
    // With coders:details (every scope), the addresses too
    const detailed = (await (await as(owner, "/coders?details=true")).json()) as { coders: { email: string }[] };
    expect(detailed.coders.map((c) => c.email)).toEqual(["anna@uni.nl"]);
    expect((await as(owner, "/coders/deletions/search", search)).status).toBe(200);
  });

  it("shows a study's ADMINs the active keys that reach the study, never the keys themselves", async () => {
    const owner = await keyFor("r@uni.nl");
    const study = (await call(owner, "createStudy", {}, { kind: "crowd", name: "Team" })).data;
    const reader = await keyFor("reader@uni.nl");
    await keyFor("stranger@uni.nl"); // no role in the study
    const session = await sessionFor("r@uni.nl");
    expect(
      (
        await call(
          session,
          "putStudyUsers",
          { id: study.id },
          {
            users: [
              { email: "r@uni.nl", role: "ADMIN" },
              { email: "reader@uni.nl", role: "READ" },
            ],
          },
        )
      ).status,
    ).toBe(204);
    const user = await ensureUser(db, "reader@uni.nl");
    const revoked = await createApiKey(db, user.id, { label: "old" });
    await query(db, "UPDATE api_keys SET revoked_at = now() WHERE id = $1", [revoked.id]);

    const keys = (await call(owner, "listStudyKeys", { id: study.id })).data;
    expect(keys.map((k) => [k.email, k.label])).toEqual([
      ["r@uni.nl", "test"],
      ["reader@uni.nl", "test"],
    ]);
    expect(JSON.stringify(keys)).not.toContain(reader);
    expect((await call(reader, "listStudyKeys", { id: study.id })).status).toBe(403);
  });

  it("stops accepting a key once it expires", async () => {
    const user = await ensureUser(db, "r@uni.nl");
    await setServerRole(db, user.id, "researcher");
    const { key, id } = await createApiKey(db, user.id, { label: "short", expiresAt: new Date(Date.now() + 60_000) });
    expect((await call(key, "getMe")).status).toBe(200);
    await query(db, "UPDATE api_keys SET expires_at = now() - interval '1 second' WHERE id = $1", [id]);
    expect((await call(key, "getMe")).status).toBe(401);
  });
});

describe("what a key's scopes keep from it", () => {
  /** Another key of r@uni.nl, with these scopes. */
  const scoped = async (scopes: ApiScope[]) =>
    (await createApiKey(db, (await ensureUser(db, "r@uni.nl")).id, { label: "scoped", scopes })).key;
  const as = (key: string, path: string, init: RequestInit = {}) =>
    app.request(`/api${path}`, {
      ...init,
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    });
  const sent = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) });

  it("a coder's answers and session values only with results:read", async () => {
    const owner = await keyFor("r@uni.nl");
    const study = (await call(owner, "createStudy", {}, { kind: "crowd", name: "Panel" })).data;
    const design = {
      session: { urlParams: [{ name: "wave" }] },
      items: [{ type: "coder_block", children: [question("q")] }],
    };
    const version = (await call(owner, "createDesignVersion", { studyId: study.id }, design)).data;
    await call(owner, "putDeployment", { studyId: study.id }, { designVersionId: version.id });
    const [link] = (await call(owner, "listLinks", { studyId: study.id })).data.links;
    const answer = await app.request(`/api/d/${study.publicId}/variables/coder`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-annotinder": "1",
        "x-link-secret": link.secret,
        "x-url-params": "wave=2",
      },
      body: JSON.stringify({ variables: { q: { done: true, values: [{ value: "yes" }] } } }),
    });
    expect(answer.status).toBe(204);
    const sessions = async (key: string) =>
      ((await (await as(key, `/study/${study.id}/sessions`)).json()) as { sessions: CoderProgress[] }).sessions;
    const [full] = await sessions(owner);
    expect(full).toMatchObject({ variables: { q: expect.anything() }, session: { wave: "2" } });
    const [plain] = await sessions(await scoped(["studies:read"]));
    expect(plain).toMatchObject({ coder: full!.coder, answers: full!.answers, variables: {}, session: {} });
  });

  it("an import deploys only with studies:deploy: else its deployment comes paused", async () => {
    const owner = await keyFor("r@uni.nl");
    const { studyId } = await setUpStudy(owner);
    const session = await sessionFor("r@uni.nl");
    const exported = await app.request(`/api/study/${studyId}/export`, {
      headers: { cookie: `annotinder_session=${session.slice(8)}`, "x-annotinder": "1" },
    });
    expect(exported.status).toBe(200);
    const bytes = new Uint8Array(await exported.arrayBuffer());
    const active = async (key: string) => {
      const res = await app.request("/api/study/import", {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/octet-stream" },
        body: bytes,
      });
      expect(res.status, await res.clone().text()).toBe(201);
      const { id } = (await res.json()) as { id: number };
      const [deployment] = await query<{ active: boolean }>(db, "SELECT active FROM deployments WHERE study_id = $1", [
        id,
      ]);
      return deployment!.active;
    };
    expect(await active(await scoped(["studies:create"]))).toBe(false);
    expect(await active(await scoped(["studies:create", "studies:deploy"]))).toBe(true);
  });

  it("a misfit unit field's value only with units:read", async () => {
    const owner = await keyFor("r@uni.nl");
    const { studyId } = await setUpStudy(owner);
    const retyped = sent("PUT", { fields: [{ name: "text", type: "number" }] });
    const writer = await scoped(["studies:read", "studies:write"]);
    const refused = (await (await as(writer, `/study/${studyId}/units/fields`, retyped)).json()) as { error: string };
    expect(refused.error).toBe("Unit 'a': its text isn't number");
    const shown = (await (await as(owner, `/study/${studyId}/units/fields`, retyped)).json()) as { error: string };
    expect(shown.error).toBe(`Unit 'a': its text ("one") isn't number`);
  });

  it("coders' names and email addresses: a taken one named, and changed, only with coders:details", async () => {
    const owner = await keyFor("r@uni.nl");
    const study = (await call(owner, "createStudy", {}, { kind: "team", name: "Signed in" })).data;
    const coders = `/study/${study.id}/coders`;
    const anna = { coders: [{ name: "anna", email: "anna@uni.nl" }] };
    const made = (await (await as(owner, coders, sent("POST", anna))).json()) as { coders: { coder: string }[] };
    const id = made.coders[0]!.coder;
    const writer = await scoped(["studies:read", "studies:write"]);

    const taken = { coders: [{ name: "bob", email: "anna@uni.nl" }] };
    const generic = await as(writer, coders, sent("POST", taken));
    expect(generic.status).toBe(409);
    const refusal = (await generic.json()) as { code: string; error: string };
    expect(refusal).toMatchObject({ code: "coder_exists" });
    expect(refusal.error).not.toContain("anna");
    expect(((await (await as(owner, coders, sent("POST", taken))).json()) as { error: string }).error).toContain(
      "anna@uni.nl",
    );
    // A new coder with an address is made; an existing one's address or name changes only with details
    const bob = { coders: [{ name: "bob", email: "bob@uni.nl" }] };
    expect((await as(writer, coders, sent("POST", bob))).status).toBe(201);
    for (const patch of [{ email: "mallory@evil.example" }, { name: "anne" }]) {
      const changed = await as(writer, `${coders}/${id}`, sent("PATCH", patch));
      expect(changed.status).toBe(403);
      expect(await changed.json()).toMatchObject({ code: "insufficient_scope" });
    }
    expect((await as(writer, `${coders}/${id}`, sent("PATCH", { pseudoId: "a. nonymous" }))).status).toBe(200);
    expect((await as(owner, `${coders}/${id}`, sent("PATCH", { email: "anna@vu.nl" }))).status).toBe(200);
  });
});

describe("studies and roles", () => {
  it("makes the creator ADMIN, and shows each researcher only their studies", async () => {
    const alice = await keyFor("alice@uni.nl");
    const bob = await keyFor("bob@uni.nl");
    const { studyId } = await setUpStudy(alice);

    expect((await call(alice, "listStudies")).data.studies.map((j) => j.id)).toEqual([studyId]);
    expect((await call(bob, "listStudies")).data.studies).toEqual([]);
    // A study that isn't theirs and one that isn't there look the same
    expect((await call(bob, "getStudy", { id: studyId, studyId })).status).toBe(404);
    expect((await call(alice, "getStudy", { id: 999, studyId: 999 })).status).toBe(404);

    // Alice gives Bob read access (emails don't depend on case): he can download, not deploy.
    const users = [
      { email: "alice@uni.nl", role: "ADMIN" },
      { email: "Bob@Uni.nl", role: "READ" },
    ];
    const twice = [...users, { email: "bob@uni.nl", role: "WRITE" }];
    const web = await sessionFor("alice@uni.nl");
    expect((await call(web, "putStudyUsers", { id: studyId, studyId }, { users: twice })).status).toBe(400);
    expect((await call(web, "putStudyUsers", { id: studyId, studyId }, { users })).status).toBe(204);
    expect((await call(bob, "listStudies")).data.studies.map((j) => j.id)).toEqual([studyId]);
    expect((await call(bob, "listAnnotations", { studyId })).status).toBe(200);
    expect((await call(bob, "putDeployment", { studyId }, { designVersionId: 1 })).status).toBe(403);
  });
});

describe("downloading annotations", () => {
  it("pages through every value in the order written, with unit and coder ids", async () => {
    const key = await keyFor("r@uni.nl");
    const { studyId, publicId, unitIds, linkSecret } = await setUpStudy(key);
    await code(publicId, linkSecret, "yes");
    await code(publicId, linkSecret, "no");

    const rows = [];
    let after: number | null = null;
    let pages = 0;
    do {
      const query: string = `?limit=3${after !== null ? `&after=${after}` : ""}`;
      const page = (await call(key, "listAnnotations", { studyId }, undefined, query)).data;
      rows.push(...page.annotations);
      after = page.next;
      pages++;
    } while (after !== null);

    expect(pages).toBe(2);
    expect(rows).toHaveLength(4); // 2 coders x 2 units x 1 variable
    expect(rows.map((r) => r.id)).toEqual([...rows.map((r) => r.id)].sort((a, b) => a - b));
    expect(new Set(rows.map((r) => r.unitId))).toEqual(new Set(unitIds));
    expect(rows.map((r) => r.externalId).sort()).toEqual(["a", "a", "b", "b"]);
    expect(rows.filter((r) => r.value.values?.[0].value === "no")).toHaveLength(2);
    expect(rows[0]).not.toHaveProperty("retiredAt");

    // Coder-level values and progress come with the coders.
    const coders = (await call(key, "listSessions", { studyId })).data.sessions;
    expect(coders.map((c) => c.finished)).toEqual([
      [{ loop: "loop_1", title: "loop", units: 2 }],
      [{ loop: "loop_1", title: "loop", units: 2 }],
    ]);
    expect(coders[0].variables).toEqual({});
  });

  it("leaves out reset values unless asked for", async () => {
    const key = await keyFor("r@uni.nl");
    const { studyId, publicId, unitIds, linkSecret } = await setUpStudy(key);
    await code(publicId, linkSecret, "yes");
    // Resetting answers is sensitive: a web session, not the key
    const reset = await call(
      await sessionFor("r@uni.nl"),
      "resetAnnotations",
      { studyId },
      { variables: ["q"], unitIds: [unitIds[0]] },
    );
    expect(reset.data).toEqual({ retired: 1 });

    expect((await call(key, "listAnnotations", { studyId })).data.annotations.map((r) => r.unitId)).toEqual([
      unitIds[1],
    ]);
    const all = (await call(key, "listAnnotations", { studyId }, undefined, "?retired=true")).data.annotations;
    expect(all).toHaveLength(2);
    expect(all.find((r) => r.unitId === unitIds[0])?.retiredAt).toBeInstanceOf(Date);
    expect(all.find((r) => r.unitId === unitIds[1])?.retiredAt).toBeNull();

    expect((await call(key, "listAnnotations", { studyId }, undefined, "?limit=0")).status).toBe(400);
  });
});
