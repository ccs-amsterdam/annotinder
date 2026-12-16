import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AccountActivityPageSchema,
  ApiKeyListedSchema,
  StudyHistorySchema,
  StudyKeySchema,
  type ApiScope,
} from "@annotinder/contracts";
import { z } from "zod";
import type { Db } from "../db/index.js";
import { createServer } from "../app.js";
import { createApiKey, ensureUser } from "../shared/accounts.js";
import { KEY_USAGE_WRITE_EVERY_MS, KeyUsage } from "../shared/keyUsage.js";
import { DEFAULT_RETENTION, deleteOldLogs } from "../shared/retention.js";
import { DEFAULT_LOGIN_LIMITS, sweepExpiredSessions } from "../shared/sessions.js";
import { exportStudy } from "../shared/studyExport.js";
import { emptyDb, query } from "./testDb.js";
import { CLIENT_ID, CLIENT_SECRET, ISSUER, mockIssuer } from "./mockIssuer.js";
import { connect, createStudy, researcher } from "./oauthFlow.js";
import { gunzipSync } from "node:zlib";

// What the server records and shows back (docs/security.md "Logs and
// retention"): how long logs are kept, a key's activity per day, the
// user's recent account activity, the client addresses with them, and the
// study's history.

const FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0";

let db: Db;
let issuer: ReturnType<typeof mockIssuer>;
let server: ReturnType<typeof createServer>;

beforeEach(async () => {
  db = await emptyDb();
  issuer = mockIssuer();
  // Behind one proxy: the address is the last entry of X-Forwarded-For
  server = createServer(db, {
    secret: "test-secret",
    trustProxy: "proxy",
    // Jane logs in through the provider and makes studies
    admins: ["jane@uni.nl"],
    login: {
      oidc: { issuer: ISSUER, clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, fetch: issuer.fetch },
      publicUrl: "http://annotinder.test",
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
});

/** A server without the login provider: AI assistants connect to http://localhost (oauthFlow.ts). */
const forAssistants = () => (server = createServer(db, { trustProxy: "proxy" }));

const from = (address: string) => ({ "x-forwarded-for": `10.9.9.9, ${address}` });
const bearer = (key: string, address = "145.1.2.3") => ({
  authorization: `Bearer ${key}`,
  "content-type": "application/json",
  ...from(address),
});
const request = (headers: Record<string, string>, path: string, method = "GET", body?: unknown) =>
  server.app.request(`/api${path}`, { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
const json = async <T>(res: Response | Promise<Response>, schema?: z.ZodType<T>): Promise<T> => {
  const response = await res;
  expect(response.status, await response.clone().text()).toBeLessThan(300);
  const body: unknown = await response.json();
  return schema ? schema.parse(body) : (body as T);
};

async function apiKey(email: string, scopes?: ApiScope[]) {
  return createApiKey(db, (await ensureUser(db, email)).id, { label: "laptop R", scopes });
}

/** Logs in through the provider from a browser at `address`; returns the session's request headers. */
async function logIn(address: string, claims: Record<string, unknown> = { email: "jane@uni.nl" }) {
  const headers = { "user-agent": FIREFOX, ...from(address) };
  const start = await server.app.request("/api/auth/login?returnTo=/", { headers });
  const cookie = start.headers.getSetCookie()[0]!.split(";")[0]!;
  const { code, state } = issuer.approve(start.headers.get("location")!, {
    email_verified: true,
    amr: ["pwd", "mfa"],
    ...claims,
  });
  const done = await server.app.request(`/api/auth/callback?code=${code}&state=${state}`, {
    headers: { ...headers, cookie },
  });
  const session = done.headers
    .getSetCookie()
    .map((set) => set.split(";")[0]!)
    .find((pair) => pair.startsWith("annotinder_session="))!;
  return { cookie: session, "x-annotinder": "1", "content-type": "application/json", ...from(address) };
}

describe("retention", () => {
  it("the hourly sweep deletes the security log, admin log and key activity older than they are kept", async () => {
    const user = await ensureUser(db, "jane@uni.nl");
    const { id: keyId } = await apiKey("jane@uni.nl");
    for (const days of [10, 200, 400])
      await query(
        db,
        "INSERT INTO security_log (user_id, event, at) VALUES ($1, 'login', now() - make_interval(days => $2))",
        [user.id, days],
      );
    for (const days of [10, 700, 800])
      await query(
        db,
        "INSERT INTO admin_log (admin, action, target, at) VALUES ('a@uni.nl', 'x', 'y', now() - make_interval(days => $1))",
        [days],
      );
    for (const days of [1, 89, 91])
      await query(
        db,
        "INSERT INTO api_key_usage (key_id, day, requests) VALUES ($1, (now() AT TIME ZONE 'UTC')::date - $2::int, 1)",
        [keyId, days],
      );
    const counts = async () =>
      (
        await query<{ security: number; admin: number; usage: number }>(
          db,
          `SELECT (SELECT count(*)::int FROM security_log) AS security, (SELECT count(*)::int FROM admin_log) AS admin,
                  (SELECT count(*)::int FROM api_key_usage) AS usage`,
        )
      )[0];

    await deleteOldLogs(db, DEFAULT_RETENTION);
    expect(await counts()).toEqual({ security: 2, admin: 2, usage: 2 });
    await deleteOldLogs(db, { securityLogDays: 100, adminLogDays: 30 });
    expect(await counts()).toEqual({ security: 1, admin: 1, usage: 2 });

    // As part of the sweep
    await query(
      db,
      "INSERT INTO admin_log (admin, action, target, at) VALUES ('a', 'x', 'y', now() - interval '2 days')",
    );
    const stop = sweepExpiredSessions(db, DEFAULT_LOGIN_LIMITS, () => {}, 10, [
      () => deleteOldLogs(db, { securityLogDays: 1, adminLogDays: 1 }),
    ]);
    await vi.waitFor(async () => expect(await counts()).toEqual({ security: 0, admin: 0, usage: 2 }));
    stop();
  });

  it("runs every step of the sweep, also after one fails", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const done: string[] = [];
    const stop = sweepExpiredSessions(db, DEFAULT_LOGIN_LIMITS, () => {}, 10, [
      () => Promise.reject(new Error("failed")),
      async () => done.push("next"),
    ]);
    await vi.waitFor(() => expect(done.length).toBeGreaterThan(0));
    stop();
    expect(logged).toHaveBeenCalledWith("The hourly sweep failed", new Error("failed"));
    logged.mockRestore();
  });
});

describe("a key's activity per day", () => {
  const usageRows = () =>
    query<{ requests: number; writes: number; address: string | null }>(
      db,
      "SELECT requests, writes, last_address AS address FROM api_key_usage ORDER BY day",
    );

  it("keeps the counts when writing them fails, without failing the request", async () => {
    const usage = new KeyUsage(db);
    const { id } = await apiKey("jane@uni.nl");
    const execute = vi.spyOn(db, "execute").mockRejectedValueOnce(new Error("database down"));
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await usage.record(id, { write: true, address: "145.1.2.3" });
    expect(logged).toHaveBeenCalledTimes(1);
    execute.mockRestore();
    logged.mockRestore();
    await usage.record(id, { write: false, address: null });
    // Only the listed keys are written
    await usage.flush([id + 1]);
    expect(await usageRows()).toEqual([]);
    await usage.flush([id]);
    expect(await usageRows()).toEqual([{ requests: 2, writes: 1, address: "145.1.2.3" }]);
  });

  it("is counted in memory and written with last_used at most once a minute per key", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date() });
    const jane = await researcher(db, "jane@uni.nl");
    const { key, id } = await apiKey("jane@uni.nl");
    await json(request(bearer(key), "/study"));
    // The first request is written at once
    expect(await usageRows()).toEqual([{ requests: 1, writes: 0, address: "145.1.2.3" }]);
    expect((await query(db, "SELECT last_used FROM api_keys"))[0]!.last_used).not.toBeNull();
    await json(request(bearer(key, "145.1.2.4"), "/study", "POST", { name: "By script", kind: "crowd" }));
    await json(request(bearer(key), "/study"));
    // Within the minute: still in memory
    expect(await usageRows()).toEqual([{ requests: 1, writes: 0, address: "145.1.2.3" }]);
    vi.setSystemTime(Date.now() + KEY_USAGE_WRITE_EVERY_MS);
    await json(request(bearer(key, "145.1.2.5"), "/study"));
    expect(await usageRows()).toEqual([{ requests: 4, writes: 1, address: "145.1.2.5" }]);

    // The user's list writes what is in memory first, and shows the last 7 days
    await json(request(bearer(key, "145.1.2.6"), "/study"));
    const [listed] = await json(request(jane, "/me/keys"), z.array(ApiKeyListedSchema));
    expect(listed!.id).toBe(id);
    expect(listed!.usage).toHaveLength(7);
    expect(listed!.usage.at(-1)).toEqual({ day: new Date().toISOString().slice(0, 10), requests: 5, writes: 1 });
    expect(listed!.usage.slice(0, 6).every((day) => day.requests === 0)).toBe(true);
    expect(listed!.lastAddress).toBe("145.1.2.6");
  });

  it("starts a new row at midnight (UTC), and is written at the sweep without another request", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-30T23:59:30Z") });
    const { key } = await apiKey("jane@uni.nl");
    await json(request(bearer(key), "/study"));
    await json(request(bearer(key), "/study"));
    vi.setSystemTime(new Date("2026-12-01T00:00:10Z"));
    await json(request(bearer(key), "/study"));
    await json(request(bearer(key), "/study"));
    await server.server.keyUsage.flush();
    expect(await query(db, "SELECT day::text, requests FROM api_key_usage ORDER BY day")).toEqual([
      { day: "2026-11-30", requests: 2 },
      { day: "2026-12-01", requests: 2 },
    ]);
  });

  it("counts a call through MCP once, as a write when it changed something", async () => {
    forAssistants();
    const jane = await researcher(db, "jane@uni.nl");
    const { key } = await connect(server.app, jane);
    const rpc = (method: string, params: object = {}) =>
      server.app.request("/api/mcp", {
        method: "POST",
        headers: { ...bearer(key, "20.1.1.1"), accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
    expect((await rpc("ping")).status).toBe(200);
    // Creating a study is several requests inside the server
    const created = await rpc("tools/call", {
      name: "create_study",
      arguments: { name: "From the chat", kind: "crowd", design: { items: [] } },
    });
    expect(created.status).toBe(200);
    await server.server.keyUsage.flush();
    expect(await usageRows()).toEqual([{ requests: 2, writes: 1, address: "20.1.1.1" }]);
  });

  it("a study's ADMINs see the counts of the keys that reach it, not where they came from", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(server.app, jane);
    const { key } = await apiKey("jane@uni.nl");
    await json(request(bearer(key), `/study/${studyId}`));
    const [studyKey] = await json(request(jane, `/study/${studyId}/keys`), z.array(StudyKeySchema));
    expect(studyKey!.usage.at(-1)).toMatchObject({ requests: 1, writes: 0 });
    expect(JSON.stringify(studyKey)).not.toContain("145.1.2.3");
  });
});

describe("recent account activity", () => {
  it("lists the user's own security log, with addresses and the browser of a login, in pages", async () => {
    const jane = await logIn("145.1.2.3");
    const bob = await logIn("80.1.1.1", { email: "bob@uni.nl", sub: "bob" });
    const studyId = await createStudy(server.app, jane, "Pilot X");
    const key = await json<{ id: number }>(
      request(jane, "/me/keys", "POST", { label: "laptop R", scopes: ["studies:read"], expiresInDays: 30 }),
    );
    await json(request(jane, `/me/keys/${key.id}/revoke`, "POST"));
    await json(
      request(jane, `/study/${studyId}/key-settings`, "PUT", {
        ai: { level: "design", data: ["results"] },
        confirmed: ["results"],
      }),
    );
    // Older than 90 days: not shown
    await query(
      db,
      "INSERT INTO security_log (user_id, event, at) SELECT user_id, 'login', now() - interval '100 days' FROM security_log LIMIT 1",
    );

    const page = await json(request(jane, "/me/activity"), AccountActivityPageSchema);
    expect(page.events.map((e) => e.event)).toEqual([
      "ai_access_allowed",
      "api_key_revoked",
      "api_key_created",
      "login",
    ]);
    expect(page.events.at(-1)).toMatchObject({
      address: "145.1.2.3",
      device: "Firefox on Linux",
      details: { provider: "idp.test", mfa: true },
    });
    expect(page.events[0]).toMatchObject({ address: "145.1.2.3", details: { study: "Pilot X" } });
    expect(page.events[1]!.details).toEqual({ key: "laptop R" });
    expect(JSON.stringify(page)).not.toContain("80.1.1.1");

    const first = await json(request(jane, "/me/activity?limit=3"), AccountActivityPageSchema);
    expect(first.events).toHaveLength(3);
    const rest = await json(request(jane, `/me/activity?limit=3&before=${first.next}`), AccountActivityPageSchema);
    expect(rest).toEqual({ events: [page.events[3]] });

    expect((await json(request(bob, "/me/activity"), AccountActivityPageSchema)).events).toHaveLength(1);
    const { key: secret } = await apiKey("jane@uni.nl");
    const byKey = await request(bearer(secret), "/me/activity");
    expect(byKey.status).toBe(403);
  });

  it("a login session keeps its address, shown with the browser in the user's sessions", async () => {
    const jane = await logIn("145.1.2.3");
    expect(await json(request(jane, "/me/sessions"))).toEqual([
      expect.objectContaining({ device: "Firefox on Linux", address: "145.1.2.3", current: true }),
    ]);
    expect(await query(db, "SELECT address FROM security_log")).toEqual([{ address: "145.1.2.3" }]);
  });

  it("without a proxy in front, a header naming an address is not believed", async () => {
    server = createServer(db);
    const jane = await researcher(db, "jane@uni.nl");
    const { key } = await apiKey("jane@uni.nl");
    await json(request(bearer(key, "6.6.6.6"), "/study"));
    await server.server.keyUsage.flush();
    // The connection's address (none in tests): not recorded
    expect(await query(db, "SELECT last_address FROM api_key_usage")).toEqual([{ last_address: null }]);
    expect((await json(request(jane, "/me/keys"), z.array(ApiKeyListedSchema)))[0]!.lastAddress).toBeNull();
  });
});

describe("the study's history", () => {
  const history = async (headers: Record<string, string>, studyId: number, query = "") =>
    json(request(headers, `/study/${studyId}/history${query}`), StudyHistorySchema);
  const SECRET_TEXT = "A secret unit text";

  it("records who changed what and how, from the web, a key and MCP, with counts and never content", async () => {
    forAssistants();
    const jane = await researcher(db, "jane@uni.nl");
    await query(db, "UPDATE users SET name = 'Jane Doe' WHERE email = 'jane@uni.nl'");
    const studyId = await createStudy(server.app, jane, "Pilot", { kind: "team" });
    const units = [1, 2].map((i) => ({ externalId: `u${i}`, data: { text: `${SECRET_TEXT} ${i}` } }));
    await json(request(jane, `/study/${studyId}/units`, "POST", { units }));
    const { coders } = await json<{ coders: { coder: string }[] }>(
      request(jane, `/study/${studyId}/coders`, "POST", { coders: [{ name: "Anna de Vries", email: "anna@uni.nl" }] }),
    );
    await json(request(jane, `/study/${studyId}/coders/delete`, "POST", { coders: [coders[0]!.coder] }));
    await json(
      request(jane, `/study/${studyId}/key-settings`, "PUT", {
        ai: { level: "design", data: ["results"] },
        confirmed: ["results"],
      }),
    );
    // Sent as it was: nothing changed
    await json(
      request(jane, `/study/${studyId}/key-settings`, "PUT", {
        ai: { level: "design", data: ["results"] },
        confirmed: ["results"],
      }),
    );

    const { key } = await apiKey("jane@uni.nl");
    const version = await json<{ id: number }>(request(bearer(key), `/study/${studyId}/design`, "POST", { items: [] }));
    const { key: mcpKey } = await connect(server.app, jane);
    const saved = await server.app.request("/api/mcp", {
      method: "POST",
      headers: { ...bearer(mcpKey), accept: "application/json, text/event-stream" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name: "save_design_draft", arguments: { studyId, design: { items: [] }, revision: 1 } },
      }),
    });
    expect(saved.status).toBe(200);

    const { changes } = await history(jane, studyId);
    expect(changes.map((c) => [c.what, c.via, c.by, c.keyName])).toEqual([
      ["design_saved", "mcp", "Jane Doe", "Test assistant"],
      ["design_version_created", "key", "Jane Doe", "laptop R"],
      ["ai_access_allowed", "web", "Jane Doe", null],
      ["coders_deleted", "web", "Jane Doe", null],
      ["coders_added", "web", "Jane Doe", null],
      ["units_uploaded", "web", "Jane Doe", null],
      ["study_created", "web", "Jane Doe", null],
    ]);
    expect(changes[0]!.details).toEqual({ designVersionId: version.id });
    expect(changes.find((c) => c.what === "units_uploaded")!.details).toEqual({ units: 2, replaced: 0 });
    expect(changes.find((c) => c.what === "coders_deleted")!.details).toMatchObject({
      count: 1,
      coders: [coders[0]!.coder],
    });
    const text = JSON.stringify(changes);
    for (const content of [SECRET_TEXT, "Anna", "anna@uni.nl"]) expect(text).not.toContain(content);
  });

  it("records dividing units and importing assignments as changed sets", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(server.app, jane, "Pilot", { kind: "team" });
    const units = [1, 2].map((i) => ({ externalId: `u${i}`, data: { text: `Unit ${i}` } }));
    await json(request(jane, `/study/${studyId}/units`, "POST", { units }));
    await json(request(jane, `/study/${studyId}/coders`, "POST", { coders: [{ name: "Anna", email: "anna@uni.nl" }] }));
    const divide = { units: { from: "all" }, sets: ["a", "b"] };
    await json(request(jane, `/study/${studyId}/sets/part_set/divide`, "POST", divide));
    const rows = [{ id: "u1", email: "anna@uni.nl" }];
    expect((await request(jane, `/study/${studyId}/coders/assignments`, "POST", { rows })).status).toBe(204);
    const { changes } = await history(jane, studyId, "?limit=2");
    expect(changes.map((c) => [c.what, c.details])).toEqual([
      ["sets_changed", { group: "coder_set" }],
      ["sets_changed", { group: "part_set" }],
    ]);
  });

  it("is read with READ, by a key with studies:read, newest first in pages; an export leaves this server's users behind", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(server.app, jane);
    for (const name of ["Two", "Three", "Four"]) await json(request(jane, `/study/${studyId}`, "PUT", { name }));
    const page = await history(jane, studyId, "?limit=2");
    expect(page.changes.map((c) => c.what)).toEqual(["settings_changed", "settings_changed"]);
    expect(page.changes[0]!.details).toEqual({ fields: ["name"] });
    const rest = await history(jane, studyId, `?limit=2&before=${page.next}`);
    expect(rest.changes.map((c) => c.what)).toEqual(["settings_changed", "study_created"]);
    expect(rest.next).toBeUndefined();

    const bob = await researcher(db, "bob@uni.nl");
    expect((await request(bob, `/study/${studyId}/history`)).status).toBe(404);
    const team = [
      { email: "jane@uni.nl", role: "ADMIN" },
      { email: "bob@uni.nl", role: "READ" },
    ];
    expect((await request(jane, `/study/${studyId}/users`, "PUT", { users: team })).status).toBe(204);
    expect((await history(bob, studyId)).changes[0]).toMatchObject({ what: "team_changed", details: { changed: 1 } });
    const { key: writer } = await apiKey("bob@uni.nl", ["studies:write"]);
    expect((await request(bearer(writer), `/study/${studyId}/history`)).status).toBe(403);

    const exported = gunzipSync((await exportStudy(db, studyId)).bytes)
      .toString("utf8")
      .trim()
      .split("\n");
    const rows = exported
      .slice(1)
      .map((line) => JSON.parse(line) as { table: string; row: Record<string, unknown> })
      .filter((line) => line.table === "study_changes");
    expect(rows).toHaveLength(5);
    for (const { row } of rows) expect([row.user_id, row.api_key_id, row.via]).toEqual([null, null, "web"]);
  });
});
