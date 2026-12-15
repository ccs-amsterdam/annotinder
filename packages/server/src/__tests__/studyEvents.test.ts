import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StudyResponseSchema, type StudyEvent } from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { createApp, type AppOptions } from "../app.js";
import { createApiKey, ensureUser, setServerRole } from "../shared/accounts.js";
import { createSession, deleteSession } from "../shared/sessions.js";
import { SESSION_COOKIE } from "../researcher/login.js";
import { MAX_STREAMS_PER_USER } from "../researcher/events.js";
import { DEFAULT_STUDY_EVENTS, StudyEvents, changedTopics } from "../shared/studyEvents.js";
import { emptyDb, query } from "./testDb.js";
import { events, presences, reading } from "./eventStream.js";

// Live updates: the study event bus, and `GET /study/:studyId/events`.

describe("the study event bus", () => {
  afterEach(() => vi.useRealTimers());

  it("tells a study's listeners, and only them, until they unsubscribe", () => {
    const events = new StudyEvents();
    const one: StudyEvent[] = [];
    const two: StudyEvent[] = [];
    const stop = events.subscribe(1, (e) => one.push(e));
    events.subscribe(2, (e) => two.push(e));
    events.publish(1, ["design"], "key");
    events.publish(1, []);
    stop();
    events.publish(1, ["units"]);
    expect(one).toEqual([{ type: "changed", what: ["design"], by: { via: "key" } }]);
    expect(two).toEqual([]);
  });

  it("makes many coders' changes one results event per interval, and none while nobody listens", () => {
    vi.useFakeTimers();
    const events = new StudyEvents({ ...DEFAULT_STUDY_EVENTS, coderActivityMs: 5000 });
    events.coderActivity(1);
    const seen: StudyEvent[] = [];
    events.subscribe(1, (e) => seen.push(e));
    vi.advanceTimersByTime(10_000);
    expect(seen).toEqual([]);
    for (let i = 0; i < 20; i++) events.coderActivity(1);
    vi.advanceTimersByTime(4999);
    expect(seen).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(seen).toEqual([{ type: "changed", what: ["results"], by: { via: "coder" } }]);
    events.coderActivity(1);
    vi.advanceTimersByTime(5000);
    expect(seen).toHaveLength(2);
  });

  it("knows what a write changes from its path", () => {
    expect(changedTopics("")).toEqual(["study"]);
    expect(changedTopics("/users")).toEqual(["study", "keys"]);
    expect(changedTopics("/design/4")).toEqual(["design"]);
    expect(changedTopics("/units/fields")).toEqual(["units", "design"]);
    expect(changedTopics("/links/3/revoke")).toEqual(["links"]);
    expect(changedTopics("/deployment/preview")).toEqual([]);
    // Read-only POSTs change nothing
    expect(changedTopics("/deployment/check")).toEqual([]);
    expect(changedTopics("/coders/deletions/search")).toEqual([]);
    // Deleting coders: their answers, so the units' counts and the deployment's status too
    expect(changedTopics("/coders/delete")).toEqual(["coders", "results", "units", "deployment"]);
    expect(changedTopics("/coders/k7m2q9xt")).toEqual(["coders", "results"]);
    expect(changedTopics("/deployment")).toContain("links");
    // Presence has its own event
    expect(changedTopics("/presence")).toEqual([]);
    // Unknown: everything
    expect(changedTopics("/key-settings")).toEqual(["keys"]);
    expect(changedTopics("/something-new")).toHaveLength(9);
  });
});

let db: Db;
let app: ReturnType<typeof createApp>;
const dev = { "content-type": "application/json", "x-dev-role": "ADMIN", "x-dev-email": "r@uni.nl" };

function start(options: Partial<AppOptions> = {}) {
  app = createApp(db, { devMode: true, secret: "test-secret", ...options });
}

beforeEach(async () => {
  db = await emptyDb();
  start();
});

async function newStudy(name: string, headers: Record<string, string> = dev): Promise<number> {
  const res = await app.request("/api/study", {
    method: "POST",
    headers,
    body: JSON.stringify({ kind: "crowd", name }),
  });
  return StudyResponseSchema.parse(await res.json()).id;
}

const rename = (id: number, name: string, headers: Record<string, string> = dev) =>
  app.request(`/api/study/${id}`, { method: "PUT", headers, body: JSON.stringify({ name }) });

async function follow(studyId: number, headers: Record<string, string> = dev) {
  const res = await app.request(`/api/study/${studyId}/events`, { headers });
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toContain("text/event-stream");
  expect(res.headers.get("x-accel-buffering")).toBe("no");
  expect(res.headers.get("content-encoding")).toBeNull();
  const stream = reading(res);
  expect(await stream.until((t) => t.includes("retry: "))).toBe(true);
  return stream;
}

describe("GET /study/:studyId/events", () => {
  it("streams what changed in the study after a write, not another study's changes, nor reads", async () => {
    const id = await newStudy("Mine");
    const other = await newStudy("Other");
    const stream = await follow(id);

    expect((await rename(other, "Other 2")).status).toBe(200);
    await app.request(`/api/study/${id}`, { headers: dev });
    expect((await rename(id, "Mine 2")).status).toBe(200);
    expect(await stream.until((t) => events(t).length > 0)).toBe(true);
    // Renaming is in the study's history too
    expect(events(stream.text)).toEqual([{ type: "changed", what: ["study", "history"], by: { via: "web" } }]);
    // A refused write changes nothing
    expect((await app.request(`/api/study/${id}/design/999`, { method: "DELETE", headers: dev })).status).toBe(404);
    await app.request(`/api/study/${id}/links/1/revoke`, { method: "POST", headers: dev });
    expect(await stream.until((t) => events(t).length > 1, 200)).toBe(false);
    await stream.close();
  });

  it("is refused without a role in the study, and without credentials", async () => {
    const id = await newStudy("Mine");
    // In development a key acts as the development headers do, and a study without user roles lets those in
    await query(
      db,
      "INSERT INTO roles (role, study_id, user_id) SELECT 'ADMIN', $1, id FROM users WHERE email = 'r@uni.nl'",
      [id],
    );
    const someone = await ensureUser(db, "someone@else.nl");
    await setServerRole(db, someone.id, "researcher");
    const stranger = { authorization: `Bearer ${(await createApiKey(db, someone.id, { label: "script" })).key}` };
    expect((await app.request(`/api/study/${id}/events`, { headers: stranger })).status).toBe(404);
    expect((await app.request(`/api/study/${id}/events`)).status).toBe(401);
  });

  it("sends a keep-alive comment, and ends once the login session ended", async () => {
    start({ devMode: false, studyEvents: { keepAliveMs: 50 } });
    const user = await ensureUser(db, "r@uni.nl");
    await setServerRole(db, user.id, "researcher");
    const key = await createSession(db, user.id, { mfa: true, authTime: new Date(), issuer: "https://idp.test" });
    const web = { "content-type": "application/json", "x-annotinder": "1", cookie: `${SESSION_COOKIE}=${key}` };
    const stream = await follow(await newStudy("Mine", web), web);

    expect(await stream.until((t) => t.includes(": keep-alive\n\n"))).toBe(true);
    await deleteSession(db, key);
    await stream.until(() => false, 300);
    expect(stream.ended).toBe(true);
  });

  it(`allows a user ${MAX_STREAMS_PER_USER} streams at once`, async () => {
    const id = await newStudy("Mine");
    const streams = await Promise.all(Array.from({ length: MAX_STREAMS_PER_USER }, () => follow(id)));
    const refused = await app.request(`/api/study/${id}/events`, { headers: dev });
    expect(refused.status).toBe(429);
    await streams[0]!.close();
    await new Promise((r) => setTimeout(r, 20));
    const again = await follow(id);
    for (const stream of [...streams.slice(1), again]) await stream.close();
  });
});

describe("presence", () => {
  const anna = { ...dev, "x-dev-email": "anna@uni.nl" };
  const here = (id: number, page: string, headers: Record<string, string> = anna, tab = "tab1") =>
    app.request(`/api/study/${id}/presence`, { method: "POST", headers, body: JSON.stringify({ tab, page }) });
  const gone = (id: number, headers: Record<string, string> = anna, tab = "tab1") =>
    app.request(`/api/study/${id}/presence`, { method: "DELETE", headers, body: JSON.stringify({ tab }) });

  it("is per tab: a user is shown once, by the tab that sent last, until their last tab leaves", async () => {
    const id = await newStudy("Mine");
    const mine = await follow(id);
    expect(await mine.until((t) => presences(t).length === 1)).toBe(true);
    await here(id, "Design");
    await here(id, "Units", anna, "tab2");
    expect(await mine.until((t) => presences(t).length === 3)).toBe(true);
    expect(presences(mine.text)[2]).toEqual(["anna@uni.nl Units"]);
    // Closing one tab: still there, in the other
    expect((await gone(id, anna, "tab2")).status).toBe(204);
    expect(await mine.until((t) => presences(t).length === 4)).toBe(true);
    expect(presences(mine.text)[3]).toEqual(["anna@uni.nl Design"]);
    // Another user can't end Anna's tab
    expect((await gone(id, dev, "tab1")).status).toBe(204);
    expect(await mine.until((t) => presences(t).length > 4, 200)).toBe(false);
    await gone(id);
    expect(await mine.until((t) => presences(t).length === 5)).toBe(true);
    expect(presences(mine.text)[4]).toEqual([]);
    await mine.close();
  });

  it("tells the study's streams who else is at work and where, not other studies' streams", async () => {
    const id = await newStudy("Mine");
    const other = await newStudy("Other");
    const mine = await follow(id);
    const elsewhere = await follow(other);
    expect(await mine.until((t) => presences(t).length === 1)).toBe(true);
    expect(presences(mine.text)).toEqual([[]]);

    expect((await here(id, "Design")).status).toBe(204);
    expect(await mine.until((t) => presences(t).length === 2)).toBe(true);
    expect(presences(mine.text)[1]).toEqual(["anna@uni.nl Design"]);
    // The same page again: no news. Yourself: never in your own stream.
    expect((await here(id, "Design")).status).toBe(204);
    expect((await here(id, "Units", dev)).status).toBe(204);
    expect(await mine.until((t) => presences(t).length === 3)).toBe(true);
    expect(presences(mine.text)[2]).toEqual(["anna@uni.nl Design"]);
    // A stream opened now starts with who is present
    const annas = await follow(id, anna);
    expect(await annas.until((t) => presences(t).length === 1)).toBe(true);
    expect(presences(annas.text)).toEqual([["r@uni.nl Units"]]);

    expect((await gone(id)).status).toBe(204);
    expect(await mine.until((t) => presences(t).length === 4)).toBe(true);
    expect(presences(mine.text)[3]).toEqual([]);
    expect(await mine.until((t) => presences(t).length > 4, 200)).toBe(false);
    // Presence is no change of the study
    expect(events(mine.text)).toEqual([]);
    expect(await elsewhere.until((t) => presences(t).length > 1, 200)).toBe(false);
    expect(presences(elsewhere.text)).toEqual([[]]);
    for (const stream of [mine, elsewhere, annas]) await stream.close();
  });

  it("ends without heartbeats, and tells the streams", async () => {
    start({ studyEvents: { presenceMs: 50 } });
    const id = await newStudy("Mine");
    const stream = await follow(id);
    expect((await here(id, "Results")).status).toBe(204);
    expect(await stream.until((t) => presences(t).length === 3)).toBe(true);
    expect(presences(stream.text)).toEqual([[], ["anna@uni.nl Results"], []]);
    await stream.close();
  });

  it("is refused for API keys, without a role in the study, and without credentials", async () => {
    const id = await newStudy("Mine");
    const owner = await ensureUser(db, "r@uni.nl");
    await query(db, "INSERT INTO roles (role, study_id, user_id) VALUES ('ADMIN', $1, $2)", [id, owner.id]);
    const key = { authorization: `Bearer ${(await createApiKey(db, owner.id, { label: "script" })).key}` };
    const refused = await here(id, "Design", key);
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "not_with_api_key" });
    expect((await gone(id, key)).status).toBe(403);
    // Anna has no role in a study with user roles
    expect((await here(id, "Design")).status).toBe(404);
    expect((await here(id, "Design", { "content-type": "application/json" })).status).toBe(401);
    expect((await here(id, "Nowhere", dev)).status).toBe(400);
  });

  it("is no activity of the login session", async () => {
    start({ devMode: false });
    const user = await ensureUser(db, "r@uni.nl");
    await setServerRole(db, user.id, "researcher");
    const key = await createSession(db, user.id, { mfa: true, authTime: new Date(), issuer: "https://idp.test" });
    const web = { "content-type": "application/json", "x-annotinder": "1", cookie: `${SESSION_COOKIE}=${key}` };
    const id = await newStudy("Mine", web);
    await query(db, "UPDATE sessions SET last_active_at = now() - interval '5 minutes'");
    const idle = async () =>
      Number(
        (await query<{ s: string }>(db, "SELECT extract(epoch FROM now() - last_active_at) AS s FROM sessions"))[0]!.s,
      );
    const before = await idle();
    expect((await here(id, "Overview", web)).status).toBe(204);
    expect(await idle()).toBeGreaterThanOrEqual(before);
  });
});
