import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../db/index.js";
import type { createApp } from "../app.js";
import { createApiKey, ensureUser } from "../shared/accounts.js";
import { emptyDb, query } from "./testDb.js";
import { BASE, appWithDocuments, connect, createStudy, researcher } from "./oauthFlow.js";

// The MCP endpoint (mcp/, docs/api/mcp.md): an assistant with a key reads
// the researcher's studies through the researcher API, within the key's
// scopes and the researcher's roles, and never gets unit texts, answers,
// coder ids or link secrets.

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

const keyFor = async (email: string, scopes?: Parameters<typeof createApiKey>[2]["scopes"]) =>
  (await createApiKey(db, (await ensureUser(db, email)).id, { label: "test", scopes })).key;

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
  });

  it("initializes, and lists the tools the key's scopes allow and the resources", async () => {
    const key = await keyFor("jane@uni.nl", ["studies:read"]);
    const init = await rpc(key, "initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    expect(init.body.result).toMatchObject({ serverInfo: { name: "annotinder" } });
    expect(String(init.body.result?.instructions)).toContain("list_studies");

    const tools = (await rpc(key, "tools/list")).body.result!.tools as { name: string }[];
    expect(tools.map((t) => t.name).sort()).toEqual([
      "get_design",
      "get_study_overview",
      "get_units_summary",
      "list_design_versions",
      "list_studies",
    ]);
    const resources = (await rpc(key, "resources/list")).body.result!.resources as { uri: string }[];
    expect(resources.map((r) => r.uri)).toEqual(
      expect.arrayContaining(["annotinder://schema/design", "annotinder://glossary", "annotinder://help/unit-loops"]),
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
});

describe("the read tools", () => {
  it("read a study through the researcher API, within the researcher's roles", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane, "Pilot");
    const { key } = await connect(app, jane);

    const studies = (await call(key, "list_studies")).structuredContent!;
    expect(studies).toEqual({ studies: [expect.objectContaining({ id: studyId, name: "Pilot", coderKind: null })] });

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
    // The internal calls authenticate with the assistant's key (and Bob's)
    expect(await query(db, "SELECT count(*)::int AS n FROM api_keys WHERE last_used IS NOT NULL")).toEqual([{ n: 2 }]);
  });

  it("never return unit texts, answers, coder ids or link secrets", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const owner = await keyFor("jane@uni.nl");
    const res = await app.request("/api/study/from-example", {
      method: "POST",
      headers: jane,
      body: JSON.stringify({ example: "swipe-sentiment" }),
    });
    expect(res.status).toBe(201);
    const studyId = ((await res.json()) as { id: number }).id;
    const get = async (path: string) =>
      (await app.request(`/api/study/${studyId}${path}`, { headers: { authorization: `Bearer ${owner}` } })).json();

    // Everything sensitive, as the researcher API gives it to a key with every scope
    const sensitive = await Promise.all(
      ["/units/page", "/coders", "/sessions", "/links", "/sets", "/annotations"].map(get),
    );
    // What a researcher may say to an assistant: the design and the study's settings
    const versionId = ((await get("/design")) as { versions: { id: number }[] }).versions.at(-1)!.id;
    // ... and the names of sets other than coders' (coder_set's are coder ids)
    const { groups } = (await get("/overview")) as { groups: { name: string }[] };
    const sets = groups.filter((g) => g.name !== "coder_set");
    const allowed = JSON.stringify([await get(`/design/${versionId}`), await get(""), sets]);
    const strings = new Set<string>();
    const collect = (v: unknown): void => {
      if (typeof v === "string") {
        // Not dates, short words, or what the design and the study say (options, field names, who codes)
        if (v.length >= 6 && !/^\d{4}-\d\d-\d\d/.test(v) && !allowed.includes(v)) strings.add(v);
      } else if (Array.isArray(v)) v.forEach(collect);
      else if (v && typeof v === "object") Object.values(v).forEach(collect);
    };
    sensitive.forEach(collect);
    expect(strings.size).toBeGreaterThan(10); // unit texts, coder ids, link secrets, ...

    const { key } = await connect(app, jane);
    const outputs = [
      await call(key, "list_studies"),
      await call(key, "get_study_overview", { studyId }),
      await call(key, "list_design_versions", { studyId }),
      await call(key, "get_design", { studyId }),
      await call(key, "get_units_summary", { studyId }),
    ];
    for (const version of [1, 2, 3]) outputs.push(await call(key, "get_design", { studyId, version }));
    const text = JSON.stringify(outputs);
    expect(text).toContain("coder_set");
    for (const s of strings) expect(text, `a tool returned "${s}"`).not.toContain(s);
    expect(text).not.toContain("@");
  });
});
