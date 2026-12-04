import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { CoderList, CoderResponse, DeletionSearchResponse, SessionResponse } from "@annotinder/contracts";
import { ensureUser } from "../shared/accounts.js";
import { createSession } from "../shared/sessions.js";
import { query } from "./testDb.js";
import {
  CODER_LOGIN,
  addCoders,
  adminHeaders,
  coder,
  coderId,
  codersInvite,
  codersWithDetails,
  createSet,
  crowd,
  db,
  deployDrafts,
  devices,
  links,
  linksByName,
  ownedBy,
  redeploy,
  restart,
  send,
  sentiment,
  server,
  useServer,
} from "./coderHarness.js";

// The study's coders (shared/studyCoders.ts, docs/coder-identity.md §2): the
// `coders` table, the researcher API on it, and what starting a session and
// deleting a coder do to it. On the seeded demo study (three units).

const request = (method: string, path: string, body?: object, headers = adminHeaders) =>
  server.request(`/api/study/1${path}`, {
    method,
    headers,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const coderList = async (search = "") => (await (await request("GET", `/coders${search}`)).json()) as CoderList;
/** The coders with their details, by name (expert coders) or participant id (a crowd's). */
const byName = async () => new Map((await codersWithDetails()).map((c) => [c.name ?? c.participantId ?? c.coder, c]));
const create = (coders: { name: string; email?: string }[]) => request("POST", "/coders", { coders });
const patch = (coder: string, body: object) => request("PATCH", `/coders/${coder}`, body);
const refusal = async (res: Response) => ({ status: res.status, ...((await res.json()) as { error: string }) });
const ID = /^[2-9a-km-np-z]{8}$/;

/** A crowd whose participant id comes from the URL (`?pid=`). */
const panel = () => redeploy({}, [crowd(undefined, { participantParam: { param: "pid", optional: true } })]);
/** A session from the demo link with these URL parameters. */
const start = (device: string, params = "", headers: Record<string, string> = {}) =>
  send(device, "/session", {}, { "x-link-secret": "demo-secret", "x-url-params": params, ...headers });

/** Logs a device's browser in, keeping the sessions it has. */
async function logIn(device: string, email: string) {
  const user = await ensureUser(db, email);
  devices.get(device)!.cookies.set("annotinder_session", await createSession(db, user.id, CODER_LOGIN));
}

/** A new device, logged in as this address. */
async function loggedIn(device: string, email: string) {
  const user = await ensureUser(db, email);
  devices.set(device, {
    cookies: new Map([["annotinder_session", await createSession(db, user.id, CODER_LOGIN)]]),
    linkSecret: null,
  });
}

describe("expert coders", () => {
  it("are made by name, with an email address or without; each gets a random id and a pseudonym", async () => {
    const res = await create([{ name: "Anna de Vries", email: "Anna@Uni.nl" }, { name: "bob" }]);
    expect(res.status).toBe(201);
    const made = ((await res.json()) as { coders: CoderResponse[] }).coders;
    expect(made.map((c) => [c.name, c.kind, c.email, c.participantId])).toEqual([
      ["Anna de Vries", "expert", "anna@uni.nl", null],
      ["bob", "expert", null, null],
    ]);
    for (const c of made) {
      expect(c.coder).toMatch(ID);
      expect(c.pseudonym).toMatch(/^[a-z]+ [a-z]+ [a-z]+$/);
    }
    expect(made[0]!.pseudonym).not.toBe(made[1]!.pseudonym);
    expect(made[1]).toMatchObject({
      assigned: 0,
      assignedDraft: 0,
      draftDiffers: false,
      done: 0,
      remaining: 0,
      sessions: 0,
      lastActive: null,
    });
    expect((await coderList()).coders.map((c) => c.coder).sort()).toEqual(made.map((c) => c.coder).sort());
  });

  it("are listed by id and pseudonym; names, email addresses and participant ids only with details", async () => {
    await addCoders([{ name: "anna", email: "anna@uni.nl" }]);
    const [plain] = (await coderList()).coders;
    expect(plain).not.toHaveProperty("name");
    expect(plain).not.toHaveProperty("email");
    expect(plain).not.toHaveProperty("participantId");
    expect(plain).not.toHaveProperty("emailVerifiedAt");
    const [detailed] = (await coderList("?details=true")).coders;
    expect(detailed).toMatchObject({ name: "anna", email: "anna@uni.nl", emailVerifiedAt: null, participantId: null });
    await query(db, "UPDATE coders SET email_verified_at = '2026-11-03T09:00:00Z'");
    const [confirmed] = (await coderList("?details=true")).coders;
    expect(new Date(confirmed!.emailVerifiedAt!).toISOString()).toBe("2026-11-03T09:00:00.000Z");
  });

  it("need the WRITE role to make or change; READ sees them, with their details", async () => {
    const reader = { ...adminHeaders, "x-dev-role": "READ" };
    expect((await request("POST", "/coders", { coders: [{ name: "anna" }] }, reader)).status).toBe(403);
    await addCoders([{ name: "anna", email: "anna@uni.nl" }]);
    const anna = await coderId("anna");
    expect((await request("PATCH", `/coders/${anna}`, { email: null }, reader)).status).toBe(403);
    const seen = (await (await request("GET", "/coders?details=true", undefined, reader)).json()) as CoderList;
    expect(seen.coders.map((c) => c.email)).toEqual(["anna@uni.nl"]);
    const writer = { ...adminHeaders, "x-dev-role": "WRITE" };
    expect((await request("POST", "/coders", { coders: [{ name: "bob" }] }, writer)).status).toBe(201);
  });

  it("a name that can't be one is refused: empty, too long, padded, with control characters or ; #", async () => {
    for (const name of ["", "x".repeat(65), " anna", "an\nna", "anna;bob", "anna#2"])
      expect([name, (await create([{ name }])).status]).toEqual([name, 400]);
    expect((await create([{ name: "anna", email: "not an address" }])).status).toBe(400);
    expect((await coderList()).coders).toEqual([]);
  });

  it("a name given twice or taken (ignoring case) refuses the whole request, naming them", async () => {
    await addCoders(["anna", "bob"]);
    expect(await refusal(await create([{ name: "carl" }, { name: "Carl" }, { name: "dora" }]))).toMatchObject({
      status: 409,
      code: "coder_exists",
      error: "Names given twice: Carl",
    });
    expect(await refusal(await create([{ name: "ANNA" }, { name: "carl" }, { name: "Bob" }]))).toMatchObject({
      status: 409,
      error: "Names of other coders already: ANNA, Bob",
    });
    expect([...(await byName()).keys()].sort()).toEqual(["anna", "bob"]);
  });

  it("an email address is one coder's in a study (ignoring case)", async () => {
    await addCoders([{ name: "anna", email: "anna@uni.nl" }]);
    expect(await refusal(await create([{ name: "bob", email: "Anna@uni.nl" }]))).toMatchObject({
      status: 409,
      error: "Email addresses of other coders already: Anna@uni.nl",
    });
    expect(
      await refusal(
        await create([
          { name: "bob", email: "b@uni.nl" },
          { name: "carl", email: "B@uni.nl" },
        ]),
      ),
    ).toMatchObject({ status: 409, error: "Email addresses given twice: B@uni.nl" });
    await query(db, "INSERT INTO studies (name, public_id) VALUES ('other', 'otherstudy01')");
    // Another study's coder may have the same name and address
    const other = await server.request("/api/study/2/coders", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ coders: [{ name: "anna", email: "anna@uni.nl" }] }),
    });
    expect(other.status).toBe(201);
  });

  it("their name, email address and pseudonym can change, by id; the id never changes", async () => {
    await addCoders(["anna", { name: "bob", email: "bob@uni.nl" }]);
    const anna = await coderId("anna");
    const set = await patch(anna, { email: "Anna@Uni.nl" });
    expect(set.status).toBe(200);
    expect(await set.json()).toMatchObject({ coder: anna, name: "anna", email: "anna@uni.nl" });
    expect((await patch(anna, { email: "anna@uni.nl" })).status).toBe(200);
    expect(await refusal(await patch(anna, { email: "BOB@uni.nl" }))).toMatchObject({
      status: 409,
      code: "coder_exists",
    });
    expect((await patch(await coderId("bob"), { email: null })).status).toBe(200);
    expect((await byName()).get("bob")!.email).toBeNull();
    // A typo in a name is fixed; another coder's name or pseudonym is refused (ignoring case)
    expect(await (await patch(anna, { name: "Anna de Vries" })).json()).toMatchObject({ coder: anna });
    expect((await refusal(await patch(anna, { name: "BOB" }))).status).toBe(409);
    const bob = (await byName()).get("bob")!;
    expect((await refusal(await patch(anna, { pseudonym: bob.pseudonym.toUpperCase() }))).status).toBe(409);
    expect(await (await patch(anna, { pseudonym: "a***s" })).json()).toMatchObject({ pseudonym: "a***s" });
    expect((await patch("nobody12", { email: "n@uni.nl" })).status).toBe(404);
    expect((await patch(anna, { email: "not an address" })).status).toBe(400);
    expect((await patch(anna, {})).status).toBe(400);
  });

  it("a crowd's coder has no name or email address to change; their pseudonym can", async () => {
    await panel();
    expect((await start("p1", "pid=P1")).status).toBe(200);
    const p1 = (await byName()).get("P1")!.coder;
    expect((await patch(p1, { name: "Paula" })).status).toBe(400);
    expect((await patch(p1, { email: "p@uni.nl" })).status).toBe(400);
    expect((await patch(p1, { pseudonym: "panel one" })).status).toBe(200);
  });
});

describe("the list of coders", () => {
  it("comes in pages, in the order the coders were made, of one kind when asked", async () => {
    await panel();
    await addCoders(["anna"]);
    await addCoders(["bob"]);
    await addCoders(["carl"]);
    expect((await start("p1", "pid=P1")).status).toBe(200);
    const all = (await coderList()).coders.map((c) => c.coder);
    expect(all).toHaveLength(4);
    const first = await coderList("?limit=2");
    expect(first.coders.map((c) => c.coder)).toEqual(all.slice(0, 2));
    expect(first.next).toBe(all[1]);
    const rest = await coderList(`?limit=2&after=${first.next}`);
    expect(rest.coders.map((c) => c.coder)).toEqual(all.slice(2));
    expect(rest.next).toBeUndefined();
    expect((await coderList("?kind=expert")).coders.map((c) => c.coder)).toEqual(all.slice(0, 3));
    expect((await coderList("?kind=crowd")).coders.map((c) => c.coder)).toEqual(all.slice(3));
    expect((await request("GET", "/coders?kind=panel")).status).toBe(400);
    expect((await request("GET", "/coders?after=nobody12")).status).toBe(400);
  });

  it("counts each expert coder's units: deployed, in the draft, answered and still to do", async () => {
    await createSet("anna", ["unit-1", "unit-2"], "coder_set");
    await createSet("bob", ["unit-3"], "coder_set");
    await redeploy({}, [codersInvite()]);
    const secrets = await linksByName();
    const anna = coder("anna", secrets.anna);
    const unit = (await anna.next())!;
    expect((await anna.submit(unit.id, sentiment("positive"))).status).toBe(200);
    // The draft gives bob another unit and takes one from anna; carl is new
    await createSet("anna", ["unit-1"], "coder_set");
    await createSet("bob", ["unit-3", "unit-2"], "coder_set");
    await addCoders(["carl"]);

    const coders = await byName();
    expect(coders.get("anna")).toMatchObject({
      assigned: 2,
      assignedDraft: 1,
      draftDiffers: true,
      done: 1,
      remaining: 1,
      sessions: 1,
    });
    expect(coders.get("anna")!.lastActive).not.toBeNull();
    expect(coders.get("bob")).toMatchObject({
      assigned: 1,
      assignedDraft: 2,
      draftDiffers: true,
      done: 0,
      remaining: 1,
    });
    expect(coders.get("carl")).toMatchObject({ assigned: 0, assignedDraft: 0, draftDiffers: false, sessions: 0 });
    // Deployed: the draft is what coders have
    await deployDrafts();
    expect((await byName()).get("bob")).toMatchObject({
      assigned: 2,
      assignedDraft: 2,
      draftDiffers: false,
      remaining: 2,
    });
  });

  it("the same number of units, but other units: the draft differs", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await redeploy({}, [codersInvite()]);
    await createSet("anna", ["unit-2"], "coder_set");
    expect((await byName()).get("anna")).toMatchObject({ assigned: 1, assignedDraft: 1, draftDiffers: true });
  });

  it("a crowd's coders have no units of their own; what they answered counts", async () => {
    await panel();
    // The participant id is part of the device's key: every request carries it
    const asP1 = { "x-link-secret": "demo-secret", "x-url-params": "pid=P1" };
    const res = await send("p1", "/loop/loop_1/next", {}, asP1);
    const [unit] = ((await res.json()) as { units: { id: number }[] }).units;
    const body = JSON.stringify({ unitId: unit!.id, variables: sentiment("negative") });
    expect((await send("p1", "/variables/unit", { method: "POST", body }, asP1)).status).toBe(200);
    expect((await byName()).get("P1")).toMatchObject({
      kind: "crowd",
      name: null,
      email: null,
      participantId: "P1",
      assigned: null,
      assignedDraft: null,
      remaining: null,
      draftDiffers: false,
      done: 1,
      sessions: 1,
    });
  });

  it("says how many units no expert coder has, deployed and in the draft; test units aside", async () => {
    expect((await coderList()).unassigned).toEqual({ live: 3, draft: 3 });
    await createSet("anna", ["unit-1"], "coder_set");
    await createSet("overlap", ["unit-2"], "test_set");
    expect((await coderList()).unassigned).toEqual({ live: 3, draft: 1 });
    await redeploy({}, [codersInvite()]);
    expect((await coderList()).unassigned).toEqual({ live: 1, draft: 1 });
    await createSet("bob", ["unit-3", "unit-1"], "coder_set");
    expect((await coderList()).unassigned).toEqual({ live: 1, draft: 0 });
  });

  it("before the first deploy there are no deployed units to count", async () => {
    await query(db, "INSERT INTO studies (name, public_id) VALUES ('new', 'newstudy0001')");
    const res = await server.request("/api/study/2/coders", { headers: adminHeaders });
    expect(((await res.json()) as CoderList).unassigned).toEqual({ live: null, draft: 0 });
  });
});

describe("the units' coder_set", () => {
  const putSets = (names: string[]) =>
    request("PUT", "/sets/coder_set", { sets: names.map((name) => ({ name, unitIds: [] })) });

  it("names expert coders by id only: unknown ids (names too) are refused, listed", async () => {
    await addCoders(["anna"]);
    const anna = await coderId("anna");
    expect(await refusal(await putSets([anna, "bob", "anna"]))).toMatchObject({
      status: 400,
      code: "unknown_coders",
      error: expect.stringContaining("coders who aren't an expert coder of this study: bob, anna."),
    });
    expect(await refusal(await putSets(["carl"]))).toMatchObject({
      error: expect.stringContaining("a coder who isn't an expert coder of this study: carl."),
    });
    expect(await query(db, "SELECT name FROM unit_sets WHERE grp = 'coder_set'")).toEqual([]);
    expect((await putSets([anna])).status).toBe(200);
  });

  it("doesn't take a crowd's coder", async () => {
    await panel();
    expect((await start("p1", "pid=P1")).status).toBe(200);
    expect((await refusal(await putSets([(await byName()).get("P1")!.coder]))).status).toBe(400);
  });

  it("a recipe brings its coders by name; one that names a coder it doesn't have is refused", async () => {
    const recipe = (coders: object[]) =>
      server.request("/api/study/from-recipe", {
        method: "POST",
        headers: { ...adminHeaders, "x-dev-email": "r@uni.nl", "x-dev-account-role": "researcher" },
        body: JSON.stringify({
          name: "From a recipe",
          units: [{ id: "u1", data: { text: "one" } }],
          coders,
          sets: [{ column: "coder_set", sets: [{ name: "anna", units: ["u1"] }] }],
          design: { items: [] },
        }),
      });
    const refused = await recipe([]);
    expect(refused.status).toBe(400);
    expect(((await refused.json()) as { error: string }).error).toContain("isn't an expert coder of this study: anna");
    const made = await recipe([{ name: "anna", email: "anna@uni.nl" }]);
    expect(made.status, await made.clone().text()).toBe(201);
    const { id } = (await made.json()) as { id: number };
    const list = (await (
      await server.request(`/api/study/${id}/coders?details=true`, { headers: adminHeaders })
    ).json()) as CoderList;
    expect(list.coders.map((c) => [c.name, c.email, c.assignedDraft])).toEqual([["anna", "anna@uni.nl", 1]]);
  });
});

describe("a crowd's coders", () => {
  const rows = () =>
    query<{ coder: string; participant_id: string | null }>(
      db,
      "SELECT coder, participant_id FROM coders ORDER BY created, participant_id",
    );

  it("every session has one: by the participant id from the link, else a new coder of its own", async () => {
    await panel();
    const anonymous = (await (await start("anonymous")).json()) as SessionResponse;
    expect(anonymous.session.coder).toMatch(ID);
    expect(anonymous.session).not.toHaveProperty("participant_id");
    expect((await start("p1", "pid=P1")).status).toBe(200);
    expect((await start("p2", "pid=P2")).status).toBe(200);
    expect((await rows()).map((r) => r.participant_id)).toEqual([null, "P1", "P2"]);
    // Another session of a known coder: the same coder
    expect((await start("p1-phone", "pid=P1", { "x-new-session": "1" })).status).toBe(200);
    expect(await rows()).toHaveLength(3);
    expect((await byName()).get("P1")!.sessions).toBe(2);
    // Another anonymous session: another coder
    expect((await start("anonymous-2")).status).toBe(200);
    expect(await rows()).toHaveLength(4);
  });

  it("a participant id that differs only in case is the same coder; it is kept as first written", async () => {
    await panel();
    const first = (await (await start("p1", "pid=Panel-7")).json()) as SessionResponse;
    expect(first.session).toMatchObject({ participant_id: "Panel-7", pseudonym: expect.any(String) });
    const again = await start("p2", "pid=PANEL-7");
    expect(await refusal(again)).toMatchObject({ status: 409, code: "coder_has_session" });
    const session = (await (await start("p2", "pid=PANEL-7", { "x-new-session": "1" })).json()) as SessionResponse;
    expect(session.session.coder).toBe(first.session.coder);
    expect((await rows()).map((r) => r.participant_id)).toEqual(["Panel-7"]);
  });

  it("a participant id like an expert coder's name is just a participant id", async () => {
    await addCoders(["anna"]);
    await panel();
    expect((await start("device", "pid=anna")).status).toBe(200);
    expect((await codersWithDetails()).find((c) => c.name === "anna")!.kind).toBe("expert");
    expect((await codersWithDetails()).find((c) => c.participantId === "anna")!.kind).toBe("crowd");
  });
});

describe("a session's coder", () => {
  it("is one of the study's coders: the database refuses any other, and deleting the coder deletes the session", async () => {
    const [link] = await query<{ id: number }>(db, "SELECT id FROM links WHERE study_id = 1");
    const insert = (coderId: string | null) =>
      query(db, "INSERT INTO coder_sessions (study_id, link_id, coder) VALUES (1, $1, $2)", [link!.id, coderId]);
    await expect(insert("nobody")).rejects.toThrow();
    await expect(insert(null)).rejects.toThrow();
    await addCoders(["anna"]);
    const anna = await coderId("anna");
    await insert(anna);
    await query(db, "DELETE FROM coders WHERE coder = $1", [anna]);
    expect(await query(db, "SELECT coder FROM coder_sessions")).toEqual([]);
  });
});

describe("expert coders who sign in", () => {
  const session = async (device: string, secret: string, headers: Record<string, string> = {}) => {
    const res = await send(device, "/session", {}, { "x-link-secret": secret, ...headers });
    return { status: res.status, body: (await res.json()) as SessionResponse & { code?: string } };
  };
  const setUp = async () => {
    await addCoders([{ name: "anna", email: "anna@uni.nl" }, { name: "bob", email: "bob@uni.nl" }, "carl"]);
    await createSet("anna", ["unit-1"], "coder_set");
    await createSet("bob", ["unit-2"], "coder_set");
    await redeploy({}, [codersInvite("login")]);
    return (await links()).filter((l) => !l.retiredAt)[0]!.secret;
  };

  it("are the coder whose email address the login has; an address that is only a name gets nothing", async () => {
    const secret = await setUp();
    await loggedIn("laptop", "Anna@Uni.nl");
    expect((await session("laptop", secret)).body).toMatchObject({
      session: { coder: await coderId("anna"), coder_name: "anna", email: "anna@uni.nl" },
      login: "anna@uni.nl",
    });
    // An expert coder whose name is an address, but who has another address to sign in with
    await addCoders([{ name: "dora@uni.nl", email: "d.jansen@uni.nl" }]);
    await createSet("dora@uni.nl", ["unit-3"], "coder_set");
    await deployDrafts();
    await loggedIn("id-only", "dora@uni.nl");
    expect(await session("id-only", secret)).toMatchObject({ status: 403, body: { code: "email_not_allowed" } });
    await loggedIn("dora", "d.jansen@uni.nl");
    expect((await session("dora", secret)).body.session.coder).toBe(await coderId("dora@uni.nl"));
  });

  it("need units: a coder outside the deployed coder set has no access", async () => {
    const secret = await setUp();
    await patch(await coderId("carl"), { email: "carl@uni.nl" });
    await loggedIn("carl", "carl@uni.nl");
    expect(await session("carl", secret)).toMatchObject({ status: 403, body: { code: "email_not_allowed" } });
  });

  it("sign in with the coder's current address; the session keeps the address it started with", async () => {
    const secret = await setUp();
    const anna = await coderId("anna");
    await loggedIn("laptop", "anna@uni.nl");
    const first = await session("laptop", secret);
    expect(first.status).toBe(200);

    expect((await patch(anna, { email: "a.devries@work.nl" })).status).toBe(200);
    // The old address is no coder's any more
    await loggedIn("old", "anna@uni.nl");
    expect(await session("old", secret)).toMatchObject({ status: 403, body: { code: "email_not_allowed" } });
    // The new one continues the coder's session
    await loggedIn("new", "a.devries@work.nl");
    expect((await session("new", secret)).body.sessionId).toBe(first.body.sessionId);
    expect(await query(db, "SELECT coder, email FROM coder_sessions")).toEqual([{ coder: anna, email: "anna@uni.nl" }]);
    // Also on a device that has only the login (no link), when the study isn't in memory (a restart)
    const withoutLink = async (device: string) => {
      useServer(restart());
      const res = await send(device, "/session");
      return { status: res.status, body: (await res.json()) as SessionResponse & { code?: string } };
    };
    await loggedIn("tablet", "A.deVries@work.nl");
    expect(await withoutLink("tablet")).toMatchObject({ status: 200, body: { sessionId: first.body.sessionId } });
    // The old address shows nothing of the study, nor does another coder's who hasn't started
    await loggedIn("old tablet", "anna@uni.nl");
    expect(await withoutLink("old tablet")).toMatchObject({ status: 404, body: { code: "link_not_found" } });
    await loggedIn("bob's", "bob@uni.nl");
    expect(await withoutLink("bob's")).toMatchObject({ status: 404, body: { code: "link_not_found" } });
    // Without an address: nobody signs in as this coder
    expect((await patch(anna, { email: null })).status).toBe(200);
    await loggedIn("later", "a.devries@work.nl");
    expect((await session("later", secret)).status).toBe(403);
  });
});

describe("deleting a coder", () => {
  const remove = async (body: object) => {
    const res = await request("POST", "/coders/delete", body);
    expect(res.status, await res.clone().text()).toBe(200);
    return (await res.json()) as { sessionIds: number[]; answers: number; coders: string[] };
  };
  const coderSets = () =>
    query<{ name: string; live: boolean }>(
      db,
      "SELECT name, live FROM unit_sets WHERE grp = 'coder_set' ORDER BY name, live",
    );
  /** anna and bob with a link each; anna answered a unit. */
  const setUp = async () => {
    await addCoders([{ name: "anna", email: "anna@uni.nl" }, "bob"]);
    await createSet("anna", ["unit-1", "unit-2"], "coder_set");
    await createSet("bob", ["unit-3"], "coder_set");
    await redeploy({}, [codersInvite()]);
    const secrets = await linksByName();
    const anna = coder("anna", secrets.anna);
    const unit = (await anna.next())!;
    expect((await anna.submit(unit.id, sentiment("positive"))).status).toBe(200);
    return { secrets, anna, ids: { anna: await coderId("anna"), bob: await coderId("bob") } };
  };

  it("removes the coder with their name and email address, their sessions and answers, and logs the sessions by id", async () => {
    const { ids } = await setUp();
    const [session] = await query<{ id: number }>(db, "SELECT id FROM coder_sessions");
    expect(await remove({ coders: [ids.anna] })).toEqual({
      sessionIds: [Number(session!.id)],
      answers: 1,
      coders: [ids.anna],
    });
    expect(await query(db, "SELECT coder, email FROM coders")).toEqual([{ coder: ids.bob, email: null }]);
    expect(await query(db, "SELECT id FROM coder_sessions")).toEqual([]);
    expect(await query(db, "SELECT id FROM annotation_values")).toEqual([]);
    const log = (await (await request("GET", "/coders/deletions")).json()) as { deletions: Record<string, unknown>[] };
    expect(log).toEqual({
      deletions: [
        {
          id: expect.any(Number),
          sessionId: Number(session!.id),
          coder: ids.anna,
          participantId: null,
          participantIdHash: null,
          requestedAt: null,
          deletedAt: expect.any(String),
          deletedBy: expect.any(String),
          answers: 1,
        },
      ],
    });
    const logged = JSON.stringify(await query(db, "SELECT * FROM session_deletions"));
    expect(logged).not.toContain("anna@uni.nl");
    expect(logged).not.toContain('"anna"');
  });

  it("takes them out of the draft's and the deployed coder set: their units have no coder", async () => {
    const { ids } = await setUp();
    expect((await coderList()).unassigned).toEqual({ live: 0, draft: 0 });
    await remove({ coders: [ids.anna] });
    expect(await coderSets()).toEqual([
      { name: ids.bob, live: false },
      { name: ids.bob, live: true },
    ]);
    expect((await coderList()).unassigned).toEqual({ live: 2, draft: 2 });
    // The other coders go on as before
    expect((await byName()).get("bob")).toMatchObject({ assigned: 1, assignedDraft: 1, draftDiffers: false });
  });

  it("deletes their own link: nobody starts as them, and the others' links work", async () => {
    const { secrets, ids } = await setUp();
    await remove({ coders: [ids.anna] });
    expect((await links()).filter((l) => !l.retiredAt).map((l) => l.params.coder)).toEqual([ids.bob]);
    const again = await send("anna-again", "/session", {}, { "x-link-secret": secrets.anna! });
    expect(await refusal(again)).toMatchObject({ status: 404, code: "link_not_found" });
    // Their browser has no session any more
    expect((await send("anna", "/session", {}, { "x-link-secret": secrets.anna! })).status).toBe(404);
    expect((await send("bob", "/session", {}, { "x-link-secret": secrets.bob! })).status).toBe(200);
  });

  it("the name can be given again: a new coder with a new id, without the earlier one's units, sessions or address", async () => {
    const { ids } = await setUp();
    await remove({ coders: [ids.anna] });
    expect((await create([{ name: "anna" }])).status).toBe(201);
    expect((await byName()).get("anna")).toMatchObject({
      email: null,
      assigned: 0,
      assignedDraft: 0,
      done: 0,
      sessions: 0,
    });
    expect(await coderId("anna")).not.toBe(ids.anna);
  });

  it("a coder made again with the name gets a new link at the next deploy, which works", async () => {
    const { secrets } = await setUp();
    await remove({ coders: [await coderId("anna")] });
    await createSet("anna", ["unit-2"], "coder_set");
    await deployDrafts();
    const now = await linksByName();
    expect(Object.keys(now).sort()).toEqual(["anna", "bob"]);
    expect(now.anna).not.toBe(secrets.anna);
    expect(now.bob).toBe(secrets.bob);
    // The new link starts the new coder, with their units and none of the earlier answers
    const anna = coder("anna's new laptop", now.anna!);
    expect((await anna.session()).session.coder).toBe(await coderId("anna"));
    expect((await anna.next())!.externalId).toBe("unit-2");
    // The earlier link stays gone
    const earlier = await send("earlier", "/session", {}, { "x-link-secret": secrets.anna! });
    expect(await refusal(earlier)).toMatchObject({ status: 404, code: "link_not_found" });
  });

  it("works for a coder who never started", async () => {
    await addCoders([{ name: "carl", email: "carl@uni.nl" }, "dora"]);
    await createSet("dora", ["unit-1"], "coder_set");
    const ids = [await coderId("carl"), await coderId("dora")];
    const removed = await remove({ coders: ids });
    expect({ ...removed, coders: removed.coders.sort() }).toEqual({ sessionIds: [], answers: 0, coders: ids.sort() });
    expect(await coderSets()).toEqual([]);
    expect((await coderList()).coders).toEqual([]);
  });

  it("by session id: an expert coder stays, with their units", async () => {
    await setUp();
    const [session] = await query<{ id: number }>(db, "SELECT id FROM coder_sessions");
    expect(await remove({ sessionIds: [Number(session!.id)] })).toMatchObject({ answers: 1, coders: [] });
    expect((await byName()).get("anna")).toMatchObject({ assigned: 2, done: 0, sessions: 0, email: "anna@uni.nl" });
  });

  it("a crowd's coder goes with their last session", async () => {
    await panel();
    const first = (await (await start("p1", "pid=P1")).json()) as SessionResponse;
    const second = (await (await start("p1-phone", "pid=P1", { "x-new-session": "1" })).json()) as SessionResponse;
    const kept = { participantIds: "keep" };
    expect(await remove({ sessionIds: [first.sessionId], ...kept })).toMatchObject({ coders: [] });
    expect((await byName()).get("P1")!.sessions).toBe(1);
    expect(await remove({ sessionIds: [second.sessionId], ...kept })).toMatchObject({ coders: [first.session.coder] });
    expect((await coderList()).coders).toEqual([]);
  });

  it("asks what the log keeps of participant ids: the id as stored, or its SHA-256", async () => {
    await panel();
    const p1 = (await (await start("p1", "pid=Panel-1")).json()) as SessionResponse;
    const p2 = (await (await start("p2", "pid=Panel-2")).json()) as SessionResponse;
    const anonymous = (await (await start("p3")).json()) as SessionResponse;
    const refused = await request("POST", "/coders/delete", { coders: [p1.session.coder] });
    expect(await refusal(refused)).toMatchObject({ status: 400, code: "participant_ids_choice" });
    // A coder without a participant id needs no choice
    expect(await remove({ coders: [anonymous.session.coder] })).toMatchObject({ answers: 0 });
    await remove({ coders: [p1.session.coder], participantIds: "keep" });
    await remove({ sessionIds: [p2.sessionId], participantIds: "hash" });
    const log = await query<{ participant_id: string | null; participant_id_hash: string | null }>(
      db,
      "SELECT participant_id, participant_id_hash FROM session_deletions ORDER BY id",
    );
    const hash = createHash("sha256").update("Panel-2").digest("hex");
    expect(log).toEqual([
      { participant_id: null, participant_id_hash: null },
      { participant_id: "Panel-1", participant_id_hash: null },
      { participant_id: null, participant_id_hash: hash },
    ]);
    // Searched by the panel's ids: found by the id kept (ignoring case) or by its hash
    const search = await request("POST", "/coders/deletions/search", { participantIds: ["panel-1", "Panel-2", "P9"] });
    const found = (await search.json()) as DeletionSearchResponse;
    expect(found.found.map((f) => [f.participantId, f.coder])).toEqual([
      ["Panel-2", p2.session.coder],
      ["panel-1", p1.session.coder],
    ]);
    expect(found.notFound).toEqual(["P9"]);
  });

  it("a crowd's coder goes with a session that is removed unused: its device moved to its login's session", async () => {
    await ownedBy("owner@example.org", { crowdSignIn: true });
    await panel();
    const signIn = { "x-use-login": "1" };
    // P1 signs in on their phone
    const phone = (await (await start("phone", "pid=P1")).json()) as SessionResponse;
    await logIn("phone", "p@example.org");
    expect(((await (await start("phone", "pid=P1", signIn)).json()) as SessionResponse).login).toBe("p@example.org");
    // On a laptop the same person starts as P2, then signs in: the laptop continues the phone's session
    const laptop = (await (await start("laptop", "pid=P2")).json()) as SessionResponse;
    expect(laptop.sessionId).not.toBe(phone.sessionId);
    expect([...(await byName()).keys()]).toEqual(["P1", "P2"]);
    await logIn("laptop", "p@example.org");
    const moved = (await (await start("laptop", "pid=P2", signIn)).json()) as SessionResponse;
    expect(moved.sessionId).toBe(phone.sessionId);
    // P2's only session was unused and is gone, and so is P2
    expect(await query(db, "SELECT coder FROM coder_sessions")).toEqual([{ coder: phone.session.coder }]);
    expect([...(await byName()).keys()]).toEqual(["P1"]);
  });

  it("a crowd's coder stays when the session a device left had answers, or they have another session", async () => {
    await ownedBy("owner@example.org", { crowdSignIn: true });
    await panel();
    const signIn = { "x-use-login": "1" };
    await start("phone", "pid=P1");
    await logIn("phone", "p@example.org");
    await start("phone", "pid=P1", signIn);
    // P2 has two sessions: the unused one a device leaves is removed, P2 stays for the other
    await start("tablet", "pid=P2");
    await start("laptop", "pid=P2", { "x-new-session": "1" });
    await logIn("laptop", "p@example.org");
    await start("laptop", "pid=P2", signIn);
    expect(await query(db, "SELECT count(*)::int AS n FROM coder_sessions")).toEqual([{ n: 2 }]);
    expect([...(await byName()).keys()]).toEqual(["P1", "P2"]);
  });
});
