import { beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Db } from "../db/index.js";
import { consentsOf, type AiPolicy, type StudyEvent } from "@annotinder/contracts";
import { createApp, createServer } from "../app.js";
import { createApiKey, ensureUser } from "../shared/accounts.js";
import { emptyDb, query } from "./testDb.js";
import { BASE, appWithDocuments, connect, createStudy, researcher } from "./oauthFlow.js";

// The MCP endpoint (mcp/, docs/api/mcp.md): an assistant with a key reads
// the researcher's studies through the researcher API, within the key's
// scopes and the researcher's roles, and never gets unit texts, answers,
// coders' names, email addresses or participant ids, or link secrets
// (coders only by their coder id and pseudonym).

let db: Db;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  db = await emptyDb();
  app = appWithDocuments(db, new Map());
});

let rpcId = 0;
async function rpc(key: string, method: string, params: Record<string, unknown> = {}) {
  const res = await app.request("/api/mcp", {
    method: "POST",
    headers: {
      authorization: `Bearer ${key}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method, params }),
  });
  const text = await res.text();
  return {
    status: res.status,
    headers: res.headers,
    text,
    body: (text ? JSON.parse(text) : null) as { result?: Record<string, unknown>; error?: { message: string } },
  };
}

type ToolResult = { structuredContent?: Record<string, unknown>; isError?: boolean; content: { text: string }[] };
const call = async (key: string, name: string, args: Record<string, unknown> = {}) =>
  (await rpc(key, "tools/call", { name, arguments: args })).body.result as ToolResult;

/** An MCP key made by the server's operator (as OAuth would make it). */
const keyFor = async (email: string, scopes?: Parameters<typeof createApiKey>[2]["scopes"]) =>
  (await createApiKey(db, (await ensureUser(db, email)).id, { label: "test", scopes, audience: "mcp" })).key;

/** A study's AI policy, set by its ADMIN in the web client (confirming each statement). */
async function setAiPolicy(headers: Record<string, string>, studyId: number, ai: AiPolicy) {
  const res = await app.request(`/api/study/${studyId}/key-settings`, {
    method: "PUT",
    headers,
    body: JSON.stringify({ ai, confirmed: consentsOf(ai) }),
  });
  expect(res.status, await res.clone().text()).toBe(200);
}

describe("connecting", () => {
  it("answers without a key, or with an expired one, with where to get one", async () => {
    const none = await app.request("/api/mcp", { method: "POST", body: "{}" });
    expect(none.status).toBe(401);
    expect(none.headers.get("www-authenticate")).toContain(
      `resource_metadata="${BASE}/.well-known/oauth-protected-resource/api/mcp"`,
    );
    const jane = await researcher(db, "jane@uni.nl");
    const { key } = await connect(app, jane);
    expect((await rpc(key, "ping")).status).toBe(200);
    await query(db, "UPDATE api_keys SET expires_at = now() - interval '1 second'");
    const expired = await rpc(key, "ping");
    expect(expired.status).toBe(401);
    expect(expired.headers.get("www-authenticate")).toContain('error="invalid_token"');
    // An API key is for the researcher API: here it gets where to get an MCP key
    const apiKey = (await createApiKey(db, (await ensureUser(db, "jane@uni.nl")).id, { label: "R" })).key;
    const notHere = await rpc(apiKey, "ping");
    expect(notHere.status).toBe(401);
    expect(JSON.parse(notHere.text)).toMatchObject({ code: "wrong_audience" });
  });

  it("initializes, and lists the tools the key's scopes allow and the resources", async () => {
    const key = await keyFor("jane@uni.nl", ["studies:read"]);
    const init = await rpc(key, "initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    expect(init.body.result).toMatchObject({ serverInfo: { name: "annotinder" } });
    const icons = (init.body.result?.serverInfo as { icons?: { src: string; mimeType: string }[] }).icons;
    expect(icons?.map((i) => i.mimeType)).toEqual(["image/png", "image/png", "image/svg+xml"]);
    expect(icons?.every((i) => /^https?:\/\/[^/]+\/(icon-\d+\.png|favicon\.svg)$/.test(i.src))).toBe(true);
    expect(String(init.body.result?.instructions)).toContain("list_studies");

    const tools = (await rpc(key, "tools/list")).body.result!.tools as { name: string }[];
    const reading = [
      "diff_draft_vs_live",
      "get_agreement",
      "get_answer_counts",
      "get_design",
      "get_progress",
      "get_study_overview",
      "get_units_summary",
      "list_coders",
      "list_design_versions",
      "list_studies",
    ];
    expect(tools.map((t) => t.name).sort()).toEqual(reading);
    // With studies:write, the tools that change studies too; creating one only with studies:create
    const both = await keyFor("jane@uni.nl", ["studies:read", "studies:write"]);
    const all = (await rpc(both, "tools/list")).body.result!.tools as { name: string }[];
    const writing = ["add_units", "save_design_draft", "set_distribution", "set_sets", "validate_design"];
    expect(all.map((t) => t.name).sort()).toEqual([...reading, ...writing].sort());
    const creator = await keyFor("jane@uni.nl", ["studies:read", "studies:create"]);
    const creating = (await rpc(creator, "tools/list")).body.result!.tools as { name: string }[];
    expect(creating.map((t) => t.name).sort()).toEqual([...reading, "create_study"].sort());
    // With results:read, the answers on units (within the study's AI policy)
    const reader = await keyFor("jane@uni.nl", ["studies:read", "results:read"]);
    const answering = (await rpc(reader, "tools/list")).body.result!.tools as { name: string }[];
    expect(answering.map((t) => t.name).sort()).toEqual([...reading, "get_unit_answers", "list_disagreements"].sort());
    // With units:read, the units themselves
    const unitReader = await keyFor("jane@uni.nl", ["studies:read", "units:read"]);
    const unitTools = (await rpc(unitReader, "tools/list")).body.result!.tools as { name: string }[];
    expect(unitTools.map((t) => t.name).sort()).toEqual([...reading, "get_units"].sort());
    // With studies:deploy, deploying and pausing
    const deployer = await keyFor("jane@uni.nl", ["studies:read", "studies:deploy"]);
    const deploying = (await rpc(deployer, "tools/list")).body.result!.tools as { name: string }[];
    expect(deploying.map((t) => t.name).sort()).toEqual([...reading, "deploy_study", "pause_study"].sort());
    const resources = (await rpc(key, "resources/list")).body.result!.resources as { uri: string }[];
    expect(resources.map((r) => r.uri)).toEqual(
      expect.arrayContaining([
        "annotinder://schema/design",
        "annotinder://glossary",
        "annotinder://help/unit-loops",
        // The server instructions send the assistant here for questions about its access
        "annotinder://help/ai-assistant",
      ]),
    );
    const schema = (await rpc(key, "resources/read", { uri: "annotinder://schema/design" })).body.result!.contents as {
      text: string;
    }[];
    expect(JSON.parse(schema[0]!.text)).toHaveProperty("properties.items");

    // A key without studies:read gets no tools (the server offers none)
    const writer = await keyFor("jane@uni.nl", ["results:read"]);
    const none = (await rpc(writer, "tools/list")).body;
    expect(none.result?.tools ?? []).toEqual([]);
  });

  it("refuses GET and DELETE: no sessions or streams", async () => {
    expect((await app.request("/api/mcp")).status).toBe(405);
    expect((await app.request("/api/mcp", { method: "DELETE" })).status).toBe(405);
  });

  it("works with the SDK's own client, as assistants connect", async () => {
    // The tests above write JSON-RPC by hand; this checks that a real client
    // (handshake, protocol version, transport) still gets along with the
    // server, also after an SDK update
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane, "Pilot");
    const closed = await createStudy(app, jane, "Closed");
    await setAiPolicy(jane, closed, { level: "none", data: [] });
    const { key } = await connect(app, jane);
    const clientFor = async (bearer: string) => {
      const client = new Client({ name: "sdk-test", version: "1" });
      const transport = new StreamableHTTPClientTransport(new URL(`${BASE}/api/mcp`), {
        requestInit: { headers: { authorization: `Bearer ${bearer}` } },
        fetch: async (url, init) => app.request(String(url), init),
      });
      await client.connect(transport);
      return client;
    };

    const client = await clientFor(key);
    expect(client.getServerVersion()).toMatchObject({ name: "annotinder" });
    expect(client.getInstructions()).toContain("list_studies");
    const tools = (await client.listTools()).tools.map((t) => t.name);
    expect(tools).toEqual(expect.arrayContaining(["list_studies", "create_study", "save_design_draft"]));
    const listed = await client.callTool({ name: "list_studies", arguments: {} });
    expect(listed.structuredContent).toEqual({ studies: [expect.objectContaining({ id: studyId, name: "Pilot" })] });
    const schema = await client.readResource({ uri: "annotinder://schema/design" });
    expect(JSON.parse((schema.contents[0] as { text: string }).text)).toHaveProperty("properties.items");
    // A refusal is a tool error the client can show, not a protocol error
    const refused = await client.callTool({ name: "get_study_overview", arguments: { studyId: closed } });
    expect(refused.isError).toBe(true);
    await client.close();

    // An expired key: the client can't connect (and would offer to sign in again)
    await query(db, "UPDATE api_keys SET expires_at = now() - interval '1 second'");
    await expect(clientFor(key)).rejects.toMatchObject({
      code: 401,
      message: expect.stringContaining("invalid_token"),
    });
  });
});

describe("the read tools", () => {
  it("read a study through the researcher API, within the researcher's roles", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane, "Pilot");
    const { key } = await connect(app, jane);

    const studies = (await call(key, "list_studies")).structuredContent!;
    expect(studies).toEqual({ studies: [expect.objectContaining({ id: studyId, name: "Pilot", join: null })] });

    const overview = (await call(key, "get_study_overview", { studyId })).structuredContent!;
    expect(overview).toMatchObject({ units: 0, sets: [], coders: { total: 0 }, deployment: null });

    // A draft, saved in the web client
    const saved = await app.request(`/api/study/${studyId}/design`, {
      method: "POST",
      headers: jane,
      body: JSON.stringify({ items: [] }),
    });
    expect(saved.status, await saved.clone().text()).toBe(201);
    expect((await call(key, "get_study_overview", { studyId })).structuredContent).toMatchObject({
      pending: { designVersion: 1 },
    });

    const versions = (await call(key, "list_design_versions", { studyId })).structuredContent!;
    expect(versions).toEqual({ versions: [expect.objectContaining({ version: 1, status: "draft" })] });
    expect(JSON.stringify(versions)).not.toContain("jane@uni.nl");

    const design = (await call(key, "get_design", { studyId })).structuredContent!;
    expect(design).toMatchObject({ version: 1, status: "draft", design: { items: expect.any(Array) } });
    expect((await call(key, "get_design", { studyId, version: 7 })).isError).toBe(true);

    expect((await call(key, "get_units_summary", { studyId })).structuredContent).toMatchObject({
      units: 0,
      fields: expect.any(Array),
    });

    // Another researcher's study: as if it didn't exist
    const bob = await keyFor("bob@uni.nl");
    const refused = await call(bob, "get_study_overview", { studyId });
    expect(refused.isError).toBe(true);
    expect(refused.content[0]!.text).toContain("Study not found");
    // The internal calls authenticate with the MCP key (and Bob's)
    expect(await query(db, "SELECT count(*)::int AS n FROM api_keys WHERE last_used IS NOT NULL")).toEqual([{ n: 2 }]);
  });

  it("never return unit texts, answers, coders' names, email addresses or participant ids, or link secrets", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    // An API key with every scope (for the researcher API), an MCP key with every scope it can have
    const owner = (await createApiKey(db, (await ensureUser(db, "jane@uni.nl")).id, { label: "R" })).key;
    const assistant = await keyFor("jane@uni.nl");
    const res = await app.request("/api/study/from-example", {
      method: "POST",
      headers: jane,
      body: JSON.stringify({ example: "swipe-sentiment" }),
    });
    expect(res.status).toBe(201);
    const studyId = ((await res.json()) as { id: number }).id;
    const get = async (path: string) =>
      (await app.request(`/api/study/${studyId}${path}`, { headers: { authorization: `Bearer ${owner}` } })).json();

    // Everything sensitive, as the researcher API gives it to a key with every scope (coders' details too)
    const sensitive = await Promise.all(
      ["/units/page", "/coders?details=true", "/sessions", "/links", "/sets", "/annotations"].map(get),
    );
    // What a researcher may say to an assistant: the design and the study's settings, the
    // sets' names, and the coders without their details (coder ids and pseudonyms)
    const versionId = ((await get("/design")) as { versions: { id: number }[] }).versions.at(-1)!.id;
    const { groups } = (await get("/overview")) as { groups: { name: string }[] };
    const allowed = JSON.stringify([await get(`/design/${versionId}`), await get(""), groups, await get("/coders")]);
    const strings = new Set<string>();
    const collect = (v: unknown): void => {
      if (typeof v === "string") {
        // Not dates, short words, or what the design and the study say (options, field names, who codes)
        if (v.length >= 6 && !/^\d{4}-\d\d-\d\d/.test(v) && !allowed.includes(v)) strings.add(v);
      } else if (Array.isArray(v)) v.forEach(collect);
      else if (v && typeof v === "object") Object.values(v).forEach(collect);
    };
    sensitive.forEach(collect);
    expect(strings.size).toBeGreaterThan(10); // unit texts, link secrets, participant ids, ...

    const { key } = await connect(app, jane, ["studies:read", "units:read", "results:read"]);
    // Even with the study's AI policy at its widest: never coders' details (an MCP key never has
    // coders:details), and no tool gives unit texts or answers
    await setAiPolicy(jane, studyId, { level: "deploy", data: ["results", "units"] });
    const outputs = [
      await call(assistant, "list_coders", { studyId }),
      await call(key, "list_studies"),
      await call(key, "get_study_overview", { studyId }),
      await call(key, "list_design_versions", { studyId }),
      await call(key, "get_design", { studyId }),
      await call(key, "get_units_summary", { studyId }),
      await call(key, "diff_draft_vs_live", { studyId }),
    ];
    for (const version of [1, 2, 3]) outputs.push(await call(key, "get_design", { studyId, version }));
    // The coders, by id and pseudonym
    expect((outputs[0]!.structuredContent!.coders as { pseudonym: string }[]).length).toBeGreaterThan(0);
    const text = JSON.stringify(outputs);
    expect(text).toContain("coder_set");
    for (const s of strings) expect(text, `a tool returned "${s}"`).not.toContain(s);
    expect(text).not.toContain("@");
  });
});

describe("the answer tools", () => {
  /** A study from an example, made in the web client by jane. */
  async function fromExample(headers: Record<string, string>, example: string) {
    const res = await app.request("/api/study/from-example", {
      method: "POST",
      headers,
      body: JSON.stringify({ example }),
    });
    expect(res.status).toBe(201);
    return ((await res.json()) as { id: number }).id;
  }

  it("give the answers on units only where the study's AI policy lets AI read answers, never the units", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await fromExample(jane, "swipe-sentiment");
    const { key } = await connect(app, jane, ["studies:read", "units:read", "results:read"]);
    const { units } = (await (await app.request(`/api/study/${studyId}/results/units`, { headers: jane })).json()) as {
      units: { externalId: string }[];
    };
    const wanted = [units[0]!.externalId, units[1]!.externalId];

    // A new study's policy: design and manage, no data
    const refused = await call(key, "get_unit_answers", { studyId, units: wanted });
    expect(refused.isError).toBe(true);
    expect(refused.content[0]!.text).toContain(`AI policy doesn't include "AI can read answers"`);

    // Even with the units' data allowed too: the answers only
    await setAiPolicy(jane, studyId, { level: "design", data: ["results", "units"] });
    const answers = (await call(key, "get_unit_answers", { studyId, units: [...wanted, "no-such-unit"] }))
      .structuredContent!;
    type Unit = { unit: string; coders: { coder: string; pseudonym: string; answers: Record<string, unknown> }[] };
    const got = answers.units as Unit[];
    expect(got.map((u) => u.unit)).toEqual(wanted);
    expect(answers.noAnswers).toEqual(["no-such-unit"]);
    expect(got.every((u) => Object.keys(u).sort().join() === "coders,unit" && u.coders.length === 3)).toBe(true);
    // One version per unit: no version per coder
    expect(got[0]!.coders.every((c) => !("version" in c))).toBe(true);
    // Coders by coder id and pseudonym, never who they are
    const listed = (await call(key, "list_coders", { studyId })).structuredContent!.coders as {
      coder: string;
      pseudonym: string;
    }[];
    const pseudonymOf = new Map(listed.map((c) => [c.coder, c.pseudonym]));
    for (const c of got[0]!.coders) expect(c.pseudonym).toBe(pseudonymOf.get(c.coder));
    const text = JSON.stringify(answers);
    expect(text).not.toContain("Example coder");
    expect(text).not.toContain("@");
    const unit = (await (
      await app.request(`/api/study/${studyId}/units/${await unitIdOf(jane, studyId, wanted[0]!)}`, { headers: jane })
    ).json()) as { data: Record<string, string> };
    expect(text).not.toContain(unit.data.headline!);
  });

  it("give spans by offset and length, never the text they mark", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await fromExample(jane, "actor-spans");
    await setAiPolicy(jane, studyId, { level: "design", data: ["results", "units"] });
    const { key } = await connect(app, jane, ["studies:read", "units:read", "results:read"]);
    const { units } = (await (await app.request(`/api/study/${studyId}/results/units`, { headers: jane })).json()) as {
      units: { externalId: string }[];
    };
    const got = (await call(key, "get_unit_answers", { studyId, units: [units[0]!.externalId] })).structuredContent!;
    type Spans = { spans?: { slices: Record<string, unknown>[] }[] };
    const slices = (got.units as { coders: { answers: Record<string, Spans> }[] }[])[0]!.coders.flatMap((c) =>
      Object.values(c.answers).flatMap((a) => (a.spans ?? []).flatMap((s) => s.slices)),
    );
    expect(slices.length).toBeGreaterThan(0);
    for (const sl of slices) expect(Object.keys(sl).sort()).toEqual(["length", "offset"]);
  });

  it("give the units' data only where the study's AI policy lets AI read it: as it is now, or as coders saw it", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await fromExample(jane, "swipe-sentiment");
    const { key } = await connect(app, jane, ["studies:read", "units:read", "results:read"]);
    const { units } = (await (
      await app.request(`/api/study/${studyId}/units?limit=10000`, { headers: jane })
    ).json()) as {
      units: { id: number; externalId: string }[];
    };
    const wanted = [units[0]!.externalId, units[1]!.externalId];
    const refused = await call(key, "get_units", { studyId, units: wanted });
    expect(refused.isError).toBe(true);
    expect(refused.content[0]!.text).toContain(`AI policy doesn't include "AI can read unit data"`);

    await setAiPolicy(jane, studyId, { level: "design", data: ["results", "units"] });
    const got = (await call(key, "get_units", { studyId, units: [...wanted, "no-such-unit"] })).structuredContent!;
    const unit = (await (
      await app.request(`/api/study/${studyId}/units/${units[0]!.id}`, { headers: jane })
    ).json()) as {
      data: Record<string, unknown>;
    };
    expect(got.units).toEqual([
      { unit: wanted[0], data: unit.data, coded: true },
      expect.objectContaining({ unit: wanted[1] }),
    ]);
    expect(got.notFound).toEqual(["no-such-unit"]);

    // A coder who saw another version of the unit (as after it was replaced and deployed again)
    const [old] = await query<{ id: number }>(
      db,
      "SELECT DISTINCT unit_version_id AS id FROM annotation_values WHERE unit_id = $1",
      [units[0]!.id],
    );
    const [made] = await query<{ id: number }>(
      db,
      "INSERT INTO unit_versions (study_id, unit_id, from_deploy) SELECT study_id, unit_id, from_deploy FROM unit_versions WHERE id = $1 RETURNING id",
      [old!.id],
    );
    await query(
      db,
      "INSERT INTO unit_version_fields (version_id, field_id, value_id) SELECT $1, field_id, value_id FROM unit_version_fields WHERE version_id = $2",
      [made!.id, old!.id],
    );
    await query(
      db,
      "UPDATE annotation_values SET unit_version_id = $1 WHERE unit_id = $2 AND session_id = (SELECT min(session_id) FROM annotation_values WHERE unit_id = $2)",
      [made!.id, units[0]!.id],
    );
    const answers = (await call(key, "get_unit_answers", { studyId, units: [wanted[0]] })).structuredContent!;
    const coders = (answers.units as { coders: { version?: number }[] }[])[0]!.coders;
    expect(coders.map((c) => c.version).sort()).toEqual([old!.id, old!.id, made!.id].sort());
    const seen = (await call(key, "get_units", { studyId, versions: [made!.id, old!.id, 999999] })).structuredContent!;
    expect(
      (seen.versions as { version: number; unit: string; data: unknown }[]).map((v) => [v.version, v.unit]),
    ).toEqual([
      [old!.id, wanted[0]],
      [made!.id, wanted[0]],
    ]);
    expect(seen.versionsNotFound).toEqual([999999]);
    expect(seen.units).toBeUndefined();
  });

  it("list the units coders disagree on, most first, without what they answered, where AI may read answers", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await fromExample(jane, "swipe-sentiment");
    const { key } = await connect(app, jane, ["studies:read", "results:read"]);
    // By the researcher's unit ids: only where the study's AI policy lets AI read answers
    expect((await call(key, "list_disagreements", { studyId })).isError).toBe(true);
    await setAiPolicy(jane, studyId, { level: "design", data: ["results"] });
    const got = (await call(key, "list_disagreements", { studyId })).structuredContent!;
    const units = got.units as { unit: string; loop: string; coders: number; disagreement: number }[];
    expect(got.coded).toBe(5);
    expect(units.length).toBe(got.disagreed);
    expect(units.every((u) => u.disagreement > 0 && u.coders === 3)).toBe(true);
    const sorted = [...units].sort((a, b) => b.disagreement - a.disagreement);
    expect(units).toEqual(sorted);
    const all = (await call(key, "list_disagreements", { studyId, all: true, top: 2 })).structuredContent!;
    expect(all.units).toHaveLength(2);
    expect(all.more).toBe(3);
    expect(JSON.stringify(got)).not.toMatch(/positive|negative|neutral/);
  });

  it("give only the answers on units, not the questions coders answer outside unit loops", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await fromExample(jane, "survey-annotations");
    await setAiPolicy(jane, studyId, { level: "design", data: ["results"] });
    const { key } = await connect(app, jane, ["studies:read", "results:read"]);
    const got = (await call(key, "get_unit_answers", { studyId, units: ["headline-1"] })).structuredContent!;
    const coders = (got.units as { coders: { answers: Record<string, unknown> }[] }[])[0]!.coders;
    expect(coders.length).toBeGreaterThan(0);
    for (const c of coders) expect(Object.keys(c.answers).sort()).toEqual(["relevance", "topic"]);
    expect(JSON.stringify(got)).not.toMatch(/age_group|interest|30-49/);
  });
});

/** A unit's id in AnnoTinder, by the researcher's unit id. */
async function unitIdOf(headers: Record<string, string>, studyId: number, externalId: string): Promise<number> {
  const { units } = (await (await app.request(`/api/study/${studyId}/units?limit=10000`, { headers })).json()) as {
    units: { id: number; externalId: string }[];
  };
  return units.find((u) => u.externalId === externalId)!.id;
}

/** A study from an example, made in the web client, and its design as get_design gives it. */
async function exampleStudy(headers: Record<string, string>, key: string) {
  const res = await app.request("/api/study/from-example", {
    method: "POST",
    headers,
    body: JSON.stringify({ example: "swipe-sentiment" }),
  });
  expect(res.status).toBe(201);
  const studyId = ((await res.json()) as { id: number }).id;
  const got = (await call(key, "get_design", { studyId })).structuredContent!;
  return { studyId, design: got.design as { items: unknown[]; session: unknown; public: unknown; units: unknown } };
}

describe("the write tools", () => {
  it("set up a study: design, units and sets, as a draft without coders", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const { key } = await connect(app, jane);
    const { studyId: exampleId, design } = await exampleStudy(jane, key);

    expect((await call(key, "validate_design", { design, studyId: exampleId })).structuredContent).toEqual({
      valid: true,
      issues: [],
    });
    const empty = (await call(key, "validate_design", { design: { items: [] } })).structuredContent!;
    expect(empty).toMatchObject({ valid: false, issues: [expect.objectContaining({ path: "items" })] });

    const text = (i: number) => `A secret unit text number ${i}`;
    const created = await call(key, "create_study", {
      name: "From the chat",
      design: { items: design.items, session: design.session },
      units: [1, 2, 3].map((i) => ({ id: `u${i}`, data: { text: text(i) } })),
      // Not in the tool's input: ignored
      deploy: true,
      coders: [{ coder: "anna" }],
    });
    expect(created.isError, created.content[0]!.text).toBeFalsy();
    const studyId = created.structuredContent!.studyId as number;
    expect(created.structuredContent).toMatchObject({ units: 3, version: 1, status: "draft" });
    const overview = (await call(key, "get_study_overview", { studyId })).structuredContent!;
    expect(overview).toMatchObject({ units: 3, coders: { total: 0 }, deployment: null });

    // Units: an existing id needs overwrite, so a batch can be sent again
    const units = [3, 4].map((i) => ({ id: `u${i}`, data: { text: text(i) } }));
    const again = await call(key, "add_units", { studyId, units });
    expect(again.isError).toBe(true);
    expect(again.content[0]!.text).toContain("u3");
    const added = await call(key, "add_units", { studyId, units, overwrite: true });
    expect(added.structuredContent).toMatchObject({ saved: 2, unitsInDraft: 4, fields: [{ name: "text" }] });

    // Sets by the researcher's unit ids
    const sets = await call(key, "set_sets", {
      studyId,
      column: "part_set",
      sets: [
        { name: "first", units: ["u1", "u2"] },
        { name: "second", units: ["u3", "u4"], ordered: true },
      ],
    });
    expect(sets.isError, sets.content[0]!.text).toBeFalsy();
    expect(sets.structuredContent).toEqual({
      column: "part_set",
      sets: [
        { name: "first", units: 2 },
        { name: "second", units: 2 },
      ],
    });
    const unknown = await call(key, "set_sets", { studyId, column: "part_set", sets: [{ name: "x", units: ["u9"] }] });
    expect(unknown.isError).toBe(true);
    expect(unknown.content[0]!.text).toContain("u9");
    // coder_set names the study's coders, added in the web client
    const coders = await call(key, "set_sets", {
      studyId,
      column: "coder_set",
      sets: [{ name: "anna", units: ["u1"] }],
    });
    expect(coders.isError).toBe(true);
    expect(coders.content[0]!.text).toContain("Add them first");

    // Which units coders get: a draft, until deployed
    const divided = { mode: "divided", divide: { priority: "random", codersPerUnit: { min: 2, max: 2 } } };
    const distribution = await call(key, "set_distribution", { studyId, distribution: divided });
    expect(distribution.isError, distribution.content[0]!.text).toBeFalsy();
    expect(distribution.structuredContent).toEqual({ inUse: [], draft: divided, deployed: null });

    // Not deployed: everything is new
    const diff = (await call(key, "diff_draft_vs_live", { studyId })).structuredContent!;
    expect(diff).toMatchObject({ liveVersion: null, draftVersion: 1, units: { added: 4, sets: true } });
    expect((diff.design as { added: string[] }).added.length).toBeGreaterThan(0);

    const outputs = JSON.stringify([created, again, added, sets, diff]);
    expect(outputs).not.toContain("secret unit text");
    expect(await query(db, "SELECT count(*)::int AS n FROM deployments WHERE study_id = $1", [studyId])).toEqual([
      { n: 0 },
    ]);
  });

  it("save the draft only on top of the revision they read, within the researcher's role", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const { key } = await connect(app, jane);
    const { studyId: exampleId, design } = await exampleStudy(jane, key);
    const created = await call(key, "create_study", { name: "Drafts", design });
    const studyId = created.structuredContent!.studyId as number;

    // A draft exists: its revision is required
    const blind = await call(key, "save_design_draft", { studyId, design });
    expect(blind.isError).toBe(true);
    expect(blind.content[0]!.text).toContain("revision 1");
    const saved = await call(key, "save_design_draft", { studyId, design, revision: 1, note: "From the chat" });
    expect(saved.structuredContent).toMatchObject({ version: 1, status: "draft", revision: 2, valid: true });
    expect((await call(key, "list_design_versions", { studyId })).structuredContent).toEqual({
      versions: [expect.objectContaining({ version: 1, note: "From the chat", revision: 2 })],
    });

    // Saved in the web editor meanwhile: refused, without saying who
    const versionId = (
      (await (await app.request(`/api/study/${studyId}/design`, { headers: jane })).json()) as {
        versions: { id: number }[];
      }
    ).versions[0]!.id;
    const web = await app.request(`/api/study/${studyId}/design/${versionId}`, {
      method: "PUT",
      headers: jane,
      body: JSON.stringify({ items: design.items, revision: 2 }),
    });
    expect(web.status).toBe(200);
    const stale = await call(key, "save_design_draft", { studyId, design, revision: 2 });
    expect(stale.isError).toBe(true);
    expect(stale.content[0]!.text).toContain("revision 3");
    expect(stale.content[0]!.text).not.toContain("jane");

    // A reader can't save
    const users = await app.request(`/api/study/${studyId}/users`, {
      method: "PUT",
      headers: jane,
      body: JSON.stringify({
        users: [
          { email: "jane@uni.nl", role: "ADMIN" },
          { email: "bob@uni.nl", role: "READ" },
        ],
      }),
    });
    expect(users.status).toBe(204);
    const bob = await keyFor("bob@uni.nl");
    expect((await call(bob, "get_design", { studyId })).isError).toBeFalsy();
    expect((await call(bob, "save_design_draft", { studyId, design, revision: 3 })).isError).toBe(true);

    // The example's design is deployed, not a draft: saving makes a new version
    const listed = (await call(key, "list_design_versions", { studyId: exampleId })).structuredContent!;
    const versions = listed.versions as { version: number; status: string }[];
    expect(versions.at(-1)!.status).toBe("live");
    const next = await call(key, "save_design_draft", { studyId: exampleId, design });
    expect(next.structuredContent).toMatchObject({
      version: versions.length + 1,
      status: "draft",
      revision: 1,
      valid: true,
    });
    const diff = (await call(key, "diff_draft_vs_live", { studyId: exampleId })).structuredContent!;
    expect(diff).toMatchObject({
      liveVersion: versions.length,
      draftVersion: versions.length + 1,
      design: { added: [], removed: [], changed: [], moved: [], reordered: [], sessionChanged: false },
    });
  });
});

describe("live updates", () => {
  it("tell who has the study open what an assistant changed, as through MCP", async () => {
    const made = createServer(db);
    app = made.app;
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane, "Pilot");
    const seen: StudyEvent[] = [];
    made.server.studyEvents.subscribe(studyId, (e) => seen.push(e));
    const key = await keyFor("jane@uni.nl", ["studies:read", "studies:write"]);
    const added = await call(key, "add_units", { studyId, units: [{ id: "u1", data: { text: "Hello" } }] });
    expect(added.isError, added.content[0]!.text).toBeFalsy();
    expect(seen.length).toBeGreaterThan(0);
    for (const event of seen) expect(event).toMatchObject({ type: "changed", by: { via: "mcp" } });
    // An API key (on the researcher API) is a key
    seen.length = 0;
    const apiKey = (await createApiKey(db, (await ensureUser(db, "jane@uni.nl")).id, { label: "R" })).key;
    const res = await app.request(`/api/study/${studyId}`, {
      method: "PUT",
      headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
      body: JSON.stringify({ name: "Pilot 2" }),
    });
    expect(res.status, await res.clone().text()).toBe(200);
    expect(seen).toEqual([expect.objectContaining({ by: { via: "key" } })]);
  });
});

describe("the deploy tools", () => {
  it("deploy in two calls: a dry run, then the deploy with its token; pause and resume", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const { key } = await connect(app, jane, ["studies:read", "studies:create", "studies:write", "studies:deploy"]);
    const { design } = await exampleStudy(jane, key);
    const text = (i: number) => `A secret unit text number ${i}`;
    const created = await call(key, "create_study", {
      name: "From the chat",
      design,
      units: [1, 2].map((i) => ({ id: `u${i}`, data: { headline: text(i) } })),
    });
    const studyId = created.structuredContent!.studyId as number;
    // The researcher chooses how coders join in AnnoTinder: by the link, no coders to add
    const chosen = await app.request(`/api/study/${studyId}`, {
      method: "PUT",
      headers: jane,
      body: JSON.stringify({ name: "From the chat", join: { signIn: false } }),
    });
    expect(chosen.status, await chosen.clone().text()).toBe(200);

    // Deploying only once the study's ADMIN let AI deploy (a new study: AI can design and manage)
    const refused = await call(key, "deploy_study", { studyId, confirm: "a token" });
    expect(refused.isError).toBe(true);
    expect(refused.content[0]!.text).toBe(
      `This study's AI policy doesn't include "AI can also deploy and pause": a study ADMIN can change that in the study's "API and MCP keys" settings`,
    );
    // "No AI": said as such, not as a missing scope (a model took that for an archived or deleted study)
    await setAiPolicy(jane, studyId, { level: "none", data: [] });
    const none = await call(key, "get_study_overview", { studyId });
    expect(none.isError).toBe(true);
    expect(none.content[0]!.text).toContain(`This study's AI policy is "No AI": AI assistants can't use it`);
    await setAiPolicy(jane, studyId, { level: "deploy", data: [] });

    // The dry run deploys nothing, and says what would happen
    const dry = await call(key, "deploy_study", { studyId });
    expect(dry.isError, dry.content[0]!.text).toBeFalsy();
    const plan = dry.structuredContent!;
    expect(plan).toMatchObject({
      dryRun: true,
      canDeploy: true,
      errors: [],
      firstDeploy: true,
      changes: { design: true, units: { added: 2 } },
      confirm: expect.any(String),
    });
    expect((plan.whatHappens as string[]).join(" ")).toContain("first deploy");
    expect(await query(db, "SELECT count(*)::int AS n FROM deployments WHERE study_id = $1", [studyId])).toEqual([
      { n: 0 },
    ]);

    // Units added since: the token no longer holds, and a new plan comes back
    await call(key, "add_units", { studyId, units: [{ id: "u3", data: { headline: text(3) } }] });
    const stale = await call(key, "deploy_study", { studyId, confirm: plan.confirm });
    expect(stale.isError, stale.content[0]!.text).toBeFalsy();
    expect(stale.structuredContent).toMatchObject({ deployed: false, changes: { units: { added: 3 } } });
    const confirm = stale.structuredContent!.confirm as string;
    expect(confirm).not.toBe(plan.confirm);

    const done = await call(key, "deploy_study", { studyId, confirm });
    expect(done.isError, done.content[0]!.text).toBeFalsy();
    expect(done.structuredContent).toMatchObject({ deployed: true, liveVersion: 1, active: true });
    // Deployed: nothing left to deploy
    const again = (await call(key, "deploy_study", { studyId })).structuredContent!;
    expect(again).toMatchObject({ changes: { design: false, units: null } });

    // The history says who, and through which assistant
    const versions = (await (
      await app.request(`/api/study/${studyId}/deployment/versions`, { headers: jane })
    ).json()) as { deployedBy: string; deployedVia: string; keyName: string }[];
    expect(versions[0]).toMatchObject({ deployedBy: "jane@uni.nl", deployedVia: "mcp", keyName: expect.any(String) });

    // Pausing and resuming: no dry run, no new deployment version
    expect((await call(key, "pause_study", { studyId, paused: true })).structuredContent).toEqual({
      active: false,
      paused: true,
    });
    expect((await call(key, "pause_study", { studyId, paused: false })).structuredContent).toMatchObject({
      active: true,
    });
    expect(
      await query(db, "SELECT count(*)::int AS n FROM deployment_versions WHERE study_id = $1", [studyId]),
    ).toEqual([{ n: 1 }]);

    // Never unit texts or link secrets
    const { links } = (await (await app.request(`/api/study/${studyId}/links`, { headers: jane })).json()) as {
      links: { secret: string }[];
    };
    const outputs = JSON.stringify([dry, stale, done]);
    expect(outputs).not.toContain("secret unit text");
    for (const link of links) expect(outputs).not.toContain(link.secret);
  });

  it("through MCP, the deploy route wants a dry run's token, except to pause", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const { key } = await connect(app, jane, ["studies:read", "studies:write", "studies:deploy"]);
    const { studyId, design } = await exampleStudy(jane, key);
    await setAiPolicy(jane, studyId, { level: "deploy", data: [] });
    await call(key, "save_design_draft", { studyId, design });
    const { versions } = (await (await app.request(`/api/study/${studyId}/design`, { headers: jane })).json()) as {
      versions: { id: number }[];
    };
    const { designVersionId } = (await (
      await app.request(`/api/study/${studyId}/deployment`, { headers: jane })
    ).json()) as { designVersionId: number };
    // As the MCP endpoint calls the route (mcp/index.ts)
    const put = (body: object) =>
      app.request(
        `/api/study/${studyId}/deployment`,
        {
          method: "PUT",
          headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
          body: JSON.stringify(body),
        },
        { mcp: true },
      );
    const refused = await put({ designVersionId: versions.at(-1)!.id });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ code: "confirm_required" });
    expect((await put({ designVersionId, active: false })).status).toBe(200);
    // The MCP key outside MCP: refused
    const script = await app.request(`/api/study/${studyId}/deployment`, {
      method: "PUT",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ designVersionId: versions.at(-1)!.id }),
    });
    expect(script.status).toBe(403);
    expect(await script.json()).toMatchObject({ code: "wrong_audience" });
  });
});

describe("in development mode", () => {
  it("a key works as the development headers do: a researcher, in studies without user roles", async () => {
    app = createApp(db, { devMode: true });
    const dev = { "x-dev-role": "ADMIN", "content-type": "application/json" };
    const made = await app.request("/api/study", {
      method: "POST",
      headers: dev,
      body: JSON.stringify({ name: "Dev" }),
    });
    expect(made.status).toBe(201);
    // The consent page's key is dev@localhost's, who has no roles
    const key = await keyFor("dev@localhost", ["studies:read", "studies:create", "studies:write"]);
    const studies = (await call(key, "list_studies")).structuredContent!;
    expect(studies).toEqual({ studies: [expect.objectContaining({ name: "Dev" })] });
    const created = await call(key, "create_study", { name: "From the chat", design: { items: [] } });
    expect(created.isError, created.content[0]!.text).toBeFalsy();
    // Its scopes still apply
    const reader = await keyFor("dev@localhost", ["studies:read"]);
    const refused = await app.request("/api/study", {
      method: "POST",
      headers: { authorization: `Bearer ${reader}`, "content-type": "application/json" },
      body: JSON.stringify({ name: "No" }),
    });
    expect(refused.status).toBe(403);
  });
});
