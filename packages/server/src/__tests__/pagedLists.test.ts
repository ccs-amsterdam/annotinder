import { describe, expect, it } from "vitest";
import type {
  CoderDeletion,
  CoderProgress,
  CoderResponse,
  LinkResponse,
  SessionResponse,
  UnitMeta,
} from "@annotinder/contracts";
import { createApiKey, ensureUser } from "../shared/accounts.js";
import { query } from "./testDb.js";
import { adminHeaders, crowdSession, db, link, quit, redeploy, requestDeletion, send, server } from "./coderHarness.js";

// The researcher's lists that grow with use, read in pages in the database
// (shared/paging.ts): the studies, units, links, sessions, the deletion
// log and the coders. On the seeded demo study (three units).

/** A page of a list: its items under `key`, and `next` (an id; the coders' a coder id). */
async function page<T>(path: string, key: string, headers: Record<string, string> = adminHeaders) {
  const res = await server.request(`/api${path}`, { headers });
  expect(res.status, path).toBe(200);
  const body = (await res.json()) as Record<string, unknown>;
  return { items: body[key] as T[], next: body.next as number | string | undefined };
}

/** The whole list, read in pages of `limit`; also how many pages that took. */
async function inPages<T>(path: string, key: string, limit: number, headers?: Record<string, string>) {
  const items: T[] = [];
  let pages = 0;
  for (let after: number | string | undefined; ; pages++) {
    const joiner = path.includes("?") ? "&" : "?";
    const got = await page<T>(`${path}${joiner}limit=${limit}${after ? `&after=${after}` : ""}`, key, headers);
    items.push(...got.items);
    if (got.next === undefined) return { items, pages: pages + 1 };
    after = got.next;
  }
}

/** A crowd, by the link, their participant id from the URL (`?pid=`). */
const panel = () => redeploy({}, [crowdSession(undefined, { participantParam: { param: "pid" } })]);
/** A crowd's single link: no participant id. */
const singleLink = () => redeploy({}, [crowdSession()]);
/** A session from the demo link with these URL parameters. */
async function start(device: string, params = "", headers: Record<string, string> = {}): Promise<SessionResponse> {
  const res = await send(
    device,
    "/session",
    {},
    { "x-link-secret": "demo-secret", "x-url-params": params, ...headers },
  );
  return (await res.json()) as SessionResponse;
}

/** An API key of a user with a role in the demo study, with these scopes. */
async function keyWith(scopes: ("studies:read" | "results:read" | "coders:details")[]) {
  const user = await ensureUser(db, "reader@uni.nl");
  await query(db, "INSERT INTO roles (role, study_id, user_id) VALUES ('READ', 1, $1)", [user.id]);
  const { key } = await createApiKey(db, user.id, { label: "reader", scopes });
  return { authorization: `Bearer ${key}` };
}

describe("the studies", () => {
  it("come newest first in pages, found by name or id", async () => {
    const made: number[] = [];
    for (const name of ["Climate talk", "Tweets", "Speeches"]) {
      const res = await server.request("/api/study", {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({ kind: "crowd", name }),
      });
      made.push(((await res.json()) as { id: number }).id);
    }
    const all = await inPages<{ id: number; name: string }>("/study", "studies", 2);
    expect(all.items.map((s) => s.id)).toEqual([...made.reverse(), 1]);
    expect(all.pages).toBe(2);
    expect((await page<{ name: string }>("/study?q=CLIM", "studies")).items.map((s) => s.name)).toEqual([
      "Climate talk",
    ]);
    expect((await page<{ id: number }>(`/study?q=%23${made[1]}`, "studies")).items.map((s) => s.id)).toEqual([made[1]]);
    // `%` is a character like any other
    expect((await page("/study?q=%25", "studies")).items).toEqual([]);
  });
});

describe("the units and links", () => {
  it("units come in id order, in pages", async () => {
    const whole = await page<UnitMeta>("/study/1/units", "units");
    const paged = await inPages<UnitMeta>("/study/1/units", "units", 2);
    expect(paged.pages).toBe(2);
    expect(paged.items).toEqual(whole.items);
    expect(whole.items.map((u) => u.id)).toEqual([...whole.items.map((u) => u.id)].sort((a, b) => a - b));
  });

  it("links come active ones first, in pages", async () => {
    for (let i = 0; i < 3; i++) await link();
    await query(db, "UPDATE links SET retired_at = now() WHERE secret = 'extra-1' OR secret = 'demo-secret'");
    const whole = await page<LinkResponse>("/study/1/links", "links");
    expect(whole.items.map((l) => l.retiredAt !== null)).toEqual([false, false, true, true]);
    const paged = await inPages<LinkResponse>("/study/1/links", "links", 1);
    expect(paged.items.map((l) => l.id)).toEqual(whole.items.map((l) => l.id));
  });
});

describe("the sessions", () => {
  /** Three sessions of coders who joined by the link: P-1, P-2 and one without a participant id, in that order. */
  async function threeSessions() {
    await panel();
    const panelists = [await start("a", "pid=P-1"), await start("b", "pid=P-2")];
    await singleLink();
    return [...panelists, await start("c")];
  }

  it("come newest first in pages; the progress is counted per page", async () => {
    const started = await threeSessions();
    const paged = await inPages<CoderProgress>("/study/1/sessions", "sessions", 2);
    expect(paged.pages).toBe(2);
    expect(paged.items.map((s) => s.id)).toEqual(started.map((s) => s.sessionId).reverse());
    expect(paged.items.every((s) => s.answers === 0)).toBe(true);
  });

  it("are found by their coder's pseudo-ID or id, and by participant id for who may see coders' details", async () => {
    const [p1, p2] = await threeSessions();
    // A pseudo-ID other than the participant id (it is that by default)
    await query(db, "UPDATE coders SET pseudo_id = 'calm red fox' WHERE coder = $1", [p1!.session.coder]);
    const coder = p2!.session.coder;
    const [pseudoId] = await query<{ pseudoId: string }>(
      db,
      `SELECT pseudo_id AS "pseudoId" FROM coders WHERE coder = $1`,
      [coder],
    );
    const found = async (q: string, headers?: Record<string, string>) =>
      (await page<CoderProgress>(`/study/1/sessions?q=${encodeURIComponent(q)}`, "sessions", headers)).items.map(
        (s) => s.id,
      );
    expect(await found("p-1")).toEqual([p1!.sessionId]);
    expect(await found(pseudoId!.pseudoId.toUpperCase())).toEqual([p2!.sessionId]);
    expect(await found(coder)).toEqual([p2!.sessionId]);
    expect(await found(`#${p1!.sessionId}`)).toEqual([p1!.sessionId]);

    // A key without coders:details: not by participant id (it would tell who is a coder)
    const reader = await keyWith(["studies:read", "results:read"]);
    expect(await found("P-1", reader)).toEqual([]);
    expect(await found(pseudoId!.pseudoId, reader)).toEqual([p2!.sessionId]);
  });

  it("of one coder, by their id, when asked; their last session is on the coders list", async () => {
    const [p1, , c] = await threeSessions();
    const coder = p1!.session.coder;
    await panel();
    const again = await start("a-phone", "pid=P-1", { "x-new-session": "1" });
    const ofCoder = await page<CoderProgress>(`/study/1/sessions?coder=${coder}`, "sessions");
    expect(ofCoder.items.map((s) => s.id)).toEqual([again.sessionId, p1!.sessionId]);
    const coders = (await page<CoderResponse>("/study/1/coders", "coders")).items;
    const lastSession = (id: string) => coders.find((x) => x.coder === id)!.lastSession;
    expect(lastSession(coder)).not.toBeNull();
    expect(new Date(lastSession(coder)!).getTime()).toBeGreaterThanOrEqual(
      new Date(lastSession(c!.session.coder)!).getTime(),
    );
  });

  it("with a deletion request only, when asked", async () => {
    const [, p2] = await threeSessions();
    const key = await quit("b", { "x-link-secret": "demo-secret", "x-url-params": "pid=P-2" });
    expect((await requestDeletion(key)).status).toBe(204);
    const requested = await page<CoderProgress>("/study/1/sessions?requested=true", "sessions");
    expect(requested.items.map((s) => s.id)).toEqual([p2!.sessionId]);
    // No session signed in
    expect((await page("/study/1/sessions?signedIn=true", "sessions")).items).toEqual([]);
  });
});

describe("the deletion log", () => {
  it("comes newest first in pages; entries that kept a participant id only for who may see them", async () => {
    const started = await (async () => {
      await panel();
      return [await start("a", "pid=P-1"), await start("b", "pid=P-2"), await start("c", "pid=P-3")];
    })();
    for (const [s, kept] of [
      [started[0]!, "keep"],
      [started[1]!, "hash"],
      [started[2]!, "keep"],
    ] as const) {
      const res = await server.request("/api/study/1/coders/delete", {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({ sessionIds: [s.sessionId], participantIds: kept }),
      });
      expect(res.status).toBe(200);
    }
    const paged = await inPages<CoderDeletion>("/study/1/coders/deletions", "deletions", 2);
    expect(paged.pages).toBe(2);
    expect(paged.items.map((d) => d.sessionId)).toEqual(started.map((s) => s.sessionId).reverse());
    const kept = await page<CoderDeletion>("/study/1/coders/deletions?kept=true", "deletions");
    expect(kept.items.map((d) => d.participantId)).toEqual(["P-3", "P-1"]);

    const reader = await keyWith(["studies:read", "results:read"]);
    expect((await page("/study/1/coders/deletions?kept=true", "deletions", reader)).items).toEqual([]);
    const shown = await page<CoderDeletion>("/study/1/coders/deletions", "deletions", reader);
    expect(shown.items.map((d) => d.participantId)).toEqual([null, null, null]);
  });
});

describe("the coders", () => {
  it("come in the order they were made, in pages, each with their own counts", async () => {
    await panel();
    for (const device of ["a", "b", "c"]) await start(device, `pid=${device}`);
    const whole = await page<CoderResponse>("/study/1/coders", "coders");
    const paged = await inPages<CoderResponse>("/study/1/coders", "coders", 2);
    expect(paged.pages).toBe(2);
    expect(paged.items).toEqual(whole.items);
    expect(whole.items.map((c) => c.sessions)).toEqual([1, 1, 1]);
  });
});
