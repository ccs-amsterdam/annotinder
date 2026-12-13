import { describe, expect, it } from "vitest";
import type { CoderEvent, CoderResponse } from "@annotinder/contracts";
import { createServer } from "../app.js";
import { DEMO_PUBLIC_ID } from "../db/publicId.js";
import { MAX_STREAMS_PER_CODER } from "../shared/coderEvents.js";
import { adminHeaders, coder, db, redeploy, server, useServer } from "./coderHarness.js";
import { events, reading } from "./eventStream.js";
import { query } from "./testDb.js";

// Live updates for coders: `GET /d/<deployment>/events` (coderStream.ts,
// shared/coderEvents.ts), what reaches it, its limits, and who is coding now.

/** A coder on device `name` with a session, and their stream, read as it comes. */
async function codingScreen(name: string) {
  const device = coder(name);
  await device.session();
  const res = await device.call("/events");
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toContain("text/event-stream");
  const stream = reading(res);
  expect(await stream.until((t) => t.includes("retry: "))).toBe(true);
  return stream;
}

/** The coder events in a stream's text. */
const coderEvents = (text: string): CoderEvent[] =>
  [...text.matchAll(/^event: \w+\ndata: (.*)$/gm)].map((m) => JSON.parse(m[1]!) as CoderEvent);

/** The id of the coder of the latest session. */
async function latestCoder(): Promise<string> {
  const [row] = await query<{ coder: string }>(db, "SELECT coder FROM coder_sessions ORDER BY id DESC LIMIT 1");
  return row!.coder;
}

const researcher = (method: string, path: string, body?: object) =>
  server.request(`/api/study/1${path}`, { method, headers: adminHeaders, body: body && JSON.stringify(body) });

async function deployedVersion(): Promise<number> {
  return ((await (await researcher("GET", "/deployment")).json()) as { designVersionId: number }).designVersionId;
}

const setActive = async (active: boolean) =>
  expect((await researcher("PUT", "/deployment", { designVersionId: await deployedVersion(), active })).status).toBe(
    200,
  );

describe("a coding session's live updates", () => {
  it("tell a coder they were blocked or unblocked, and no other coder", async () => {
    const other = await codingScreen("other");
    const mine = await codingScreen("mine");
    const id = await latestCoder();
    expect((await researcher("POST", "/coders/update", { coders: [id], blocked: true })).status).toBe(200);
    expect(await mine.until((t) => coderEvents(t).length > 0)).toBe(true);
    expect(coderEvents(mine.text)).toEqual([{ type: "access", change: "blocked" }]);
    // A blocked coder's screen, open or opened again, hears that they may go on
    const again = await coder("mine").call("/events");
    expect(again.status).toBe(200);
    await again.body?.cancel();
    expect((await researcher("POST", "/coders/update", { coders: [id], blocked: false })).status).toBe(200);
    expect(await mine.until((t) => coderEvents(t).length > 1)).toBe(true);
    expect(coderEvents(mine.text)[1]).toEqual({ type: "access", change: "unblocked" });
    expect(await other.until((t) => coderEvents(t).length > 0, 200)).toBe(false);
    await Promise.all([mine.close(), other.close()]);
  });

  it("tell a coder their units changed when the researchers move them", async () => {
    const mine = await codingScreen("mine");
    const id = await latestCoder();
    // A way per coder: a Mixed study
    expect((await researcher("PUT", "/distribution", { distribution: { mode: "mixed" } })).status).toBe(200);
    const deployed = { designVersionId: await deployedVersion() };
    expect((await researcher("PUT", "/deployment", deployed)).status).toBe(200);
    expect((await researcher("POST", "/coders/update", { coders: [id], distribution: "all" })).status).toBe(200);
    expect(await mine.until((t) => coderEvents(t).length > 1)).toBe(true);
    expect(coderEvents(mine.text)).toEqual([{ type: "deployed" }, { type: "units" }]);
    await mine.close();
  });

  it("tell every coder of the study of a pause, a resume and a new version", async () => {
    const a = await codingScreen("a");
    const b = await codingScreen("b");
    await setActive(false);
    await setActive(true);
    await redeploy({});
    for (const stream of [a, b]) {
      expect(await stream.until((t) => coderEvents(t).length >= 3)).toBe(true);
      expect(coderEvents(stream.text)).toEqual([
        { type: "access", change: "paused" },
        { type: "access", change: "resumed" },
        { type: "deployed" },
      ]);
    }
    await Promise.all([a.close(), b.close()]);
  });

  it("go on after a deploy, with the old version (the client then loads the session again)", async () => {
    const device = coder("mine");
    const { version } = await device.session();
    await redeploy({});
    const res = await device.call("/events", { headers: { "x-annotinder-version": String(version) } });
    expect(res.status).toBe(200);
    await res.body?.cancel();
  });

  it("never start a session, and aren't in previews", async () => {
    const res = await coder("new").call("/events");
    expect(res.status).toBe(404);
    expect(((await res.json()) as { code: string }).code).toBe("link_not_found");
    expect(await query(db, "SELECT id FROM coder_sessions")).toEqual([]);
    const preview = await server.request(`/api/d/${DEMO_PUBLIC_ID}.preview/events`, {
      headers: { "x-annotinder": "1" },
    });
    expect(preview.status).toBe(404);
  });
});

describe("the limits of coders' streams", () => {
  it("refuse streams above the server's maximum (503 streams_full), until one closes", async () => {
    useServer(createServer(db, { devMode: true, secret: "test-secret", coderStreams: 1 }).app);
    const first = await codingScreen("a");
    const b = coder("b");
    await b.session();
    const refused = await b.call("/events");
    expect(refused.status).toBe(503);
    expect(((await refused.json()) as { code: string }).code).toBe("streams_full");
    await first.close();
    await new Promise((r) => setTimeout(r, 20));
    const again = await b.call("/events");
    expect(again.status).toBe(200);
    await again.body?.cancel();
  });

  it(`allow a coder ${MAX_STREAMS_PER_CODER} at once`, async () => {
    const device = coder("mine");
    await device.session();
    const open = await Promise.all(Array.from({ length: MAX_STREAMS_PER_CODER }, () => device.call("/events")));
    expect(open.map((res) => res.status)).toEqual(open.map(() => 200));
    expect((await device.call("/events")).status).toBe(429);
    await Promise.all(open.map((res) => res.body?.cancel()));
  });
});

describe("coding now", () => {
  const codingNow = async () => {
    const res = await researcher("GET", "/coders");
    return ((await res.json()) as { coders: CoderResponse[] }).coders.filter((c) => c.codingNow).map((c) => c.coder);
  };

  it("is shown in the coder list while a coder's stream is open, and the Coders page hears of it", async () => {
    const started = createServer(db, { devMode: true, secret: "test-secret", studyEvents: { coderActivityMs: 20 } });
    useServer(started.app);
    const studyStream = reading(await server.request("/api/study/1/events", { headers: adminHeaders }));
    const mine = await codingScreen("mine");
    const id = await latestCoder();
    expect(await codingNow()).toEqual([id]);
    expect(started.server.coderEvents.openStreams).toBe(1);
    expect(
      await studyStream.until((t) => events(t).some((e) => e.type === "changed" && e.what.includes("coders"))),
    ).toBe(true);
    await mine.close();
    await new Promise((r) => setTimeout(r, 20));
    expect(await codingNow()).toEqual([]);
    expect(started.server.coderEvents.openStreams).toBe(0);
    await studyStream.close();
  });
});
