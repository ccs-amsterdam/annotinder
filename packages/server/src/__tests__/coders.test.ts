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
  coderId,
  teamSession,
  codersWithDetails,
  createSet,
  crowdSession,
  db,
  deployDrafts,
  devices,
  links,
  studyLink,
  signedInCoder,
  signIn,
  redeploy,
  restart,
  send,
  sentiment,
  server,
  useServer,
  setWho,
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
/** The coders with their details, by name (coders who sign in) or participant id (coders who joined by the link). */
const byName = async () => new Map((await codersWithDetails()).map((c) => [c.name ?? c.participantId ?? c.coder, c]));
/** Adds coders to study 1, a team. */
const create = async (coders: { name?: string; email: string }[]) => {
  await setWho({ kind: "team" });
  return request("POST", "/coders", { coders });
};
const patch = (coder: string, body: object) => request("PATCH", `/coders/${coder}`, body);
const refusal = async (res: Response) => ({ status: res.status, ...((await res.json()) as { error: string }) });
const ID = /^[2-9a-km-np-z]{8}$/;

/** A crowd, by the link, their participant id from the URL (`?pid=`). */
const panel = () => redeploy({}, [crowdSession(undefined, { participantParam: { param: "pid" } })]);
/** A crowd's single link: no participant id. */
const singleLink = () => redeploy({}, [crowdSession()]);
/** A session from the demo link with these URL parameters. */
const start = (device: string, params = "", headers: Record<string, string> = {}) =>
  send(device, "/session", {}, { "x-link-secret": "demo-secret", "x-url-params": params, ...headers });

/** A new device, logged in as this address. */
async function loggedIn(device: string, email: string) {
  const user = await ensureUser(db, email);
  devices.set(device, {
    cookies: new Map([["annotinder_session", await createSession(db, user.id, CODER_LOGIN)]]),
    linkSecret: null,
  });
}

describe("coders a researcher adds", () => {
  it("are made by email address, with a name or without; each gets a random id and a pseudo-ID", async () => {
    const res = await create([{ name: "Anna de Vries", email: "Anna@Uni.nl" }, { email: "bob@uni.nl" }]);
    expect(res.status).toBe(201);
    const made = ((await res.json()) as { coders: CoderResponse[] }).coders;
    expect(made.map((c) => [c.name, c.joinedBy, c.email, c.participantId])).toEqual([
      ["Anna de Vries", "invited", "anna@uni.nl", null],
      [null, "invited", "bob@uni.nl", null],
    ]);
    for (const c of made) {
      expect(c.coder).toMatch(ID);
      expect(c.pseudoId).toMatch(/^[a-z]+ [a-z]+ [a-z]+$/);
    }
    expect(made[0]!.pseudoId).not.toBe(made[1]!.pseudoId);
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

  it("are listed by id and pseudo-ID; names, email addresses and participant ids only with details", async () => {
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
    expect((await request("POST", "/coders", { coders: [{ email: "a@uni.nl" }] }, reader)).status).toBe(403);
    await addCoders([{ name: "anna", email: "anna@uni.nl" }]);
    const anna = await coderId("anna");
    expect((await request("PATCH", `/coders/${anna}`, { name: null }, reader)).status).toBe(403);
    const seen = (await (await request("GET", "/coders?details=true", undefined, reader)).json()) as CoderList;
    expect(seen.coders.map((c) => c.email)).toEqual(["anna@uni.nl"]);
    const writer = { ...adminHeaders, "x-dev-role": "WRITE" };
    expect((await request("POST", "/coders", { coders: [{ email: "b@uni.nl" }] }, writer)).status).toBe(201);
  });

  it("a name that can't be one is refused: empty, too long, padded, with control characters or ; #", async () => {
    for (const name of ["", "x".repeat(65), " anna", "an\nna", "anna;bob", "anna#2"])
      expect([name, (await create([{ name, email: "a@uni.nl" }])).status]).toEqual([name, 400]);
    expect((await create([{ name: "anna", email: "not an address" }])).status).toBe(400);
    expect((await request("POST", "/coders", { coders: [{ name: "anna" }] })).status).toBe(400);
    expect((await coderList()).coders).toEqual([]);
  });

  it("a name may be another coder's too", async () => {
    await addCoders(["anna"]);
    expect(
      (
        await create([
          { name: "Anna", email: "anna2@uni.nl" },
          { name: "Anna", email: "anna3@uni.nl" },
        ])
      ).status,
    ).toBe(201);
    expect((await codersWithDetails()).map((c) => c.name)).toEqual(["anna", "Anna", "Anna"]);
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
    await query(db, "INSERT INTO studies (name, public_id, kind) VALUES ('other', 'otherstudy01', 'team')");
    // Another study's coder may have the same name and address
    const other = await server.request("/api/study/2/coders", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ coders: [{ name: "anna", email: "anna@uni.nl" }] }),
    });
    expect(other.status).toBe(201);
  });

  it("their name, email address and pseudo-ID can change, by id; the id never changes", async () => {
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
    // An address stays: it can't be removed
    expect((await patch(await coderId("bob"), { email: null })).status).toBe(400);
    // A name changes or goes; it may be another coder's too; another coder's pseudo-ID is refused (ignoring case)
    expect(await (await patch(anna, { name: "Anna de Vries" })).json()).toMatchObject({ coder: anna });
    expect((await patch(anna, { name: "BOB" })).status).toBe(200);
    expect(await (await patch(anna, { name: null })).json()).toMatchObject({ name: null });
    expect(await (await patch(anna, { name: "anna" })).json()).toMatchObject({ name: "anna" });
    const bob = (await byName()).get("bob")!;
    expect((await refusal(await patch(anna, { pseudoId: bob.pseudoId.toUpperCase() }))).status).toBe(409);
    expect(await (await patch(anna, { pseudoId: "a***s" })).json()).toMatchObject({ pseudoId: "a***s" });
    expect((await patch("nobody12", { email: "n@uni.nl" })).status).toBe(404);
    expect((await patch(anna, { email: "not an address" })).status).toBe(400);
    expect((await patch(anna, {})).status).toBe(400);
  });

  it("a coder who joined by the link has no name or email address to change; their pseudo-ID can", async () => {
    await panel();
    expect((await start("p1", "pid=P1")).status).toBe(200);
    expect((await start("p2", "pid=P2")).status).toBe(200);
    // Their pseudo-ID is the participant id
    const p1 = (await byName()).get("P1")!;
    expect(p1.pseudoId).toBe("P1");
    expect((await patch(p1.coder, { name: "Paula" })).status).toBe(400);
    expect((await patch(p1.coder, { email: "p@uni.nl" })).status).toBe(400);
    // Unique in the study (ignoring case); an editor may change it, a reader not
    expect((await refusal(await patch(p1.coder, { pseudoId: "p2" }))).status).toBe(409);
    const editor = { ...adminHeaders, "x-dev-role": "WRITE" };
    const reader = { ...adminHeaders, "x-dev-role": "READ" };
    expect((await request("PATCH", `/coders/${p1.coder}`, { pseudoId: "panel one" }, reader)).status).toBe(403);
    expect((await request("PATCH", `/coders/${p1.coder}`, { pseudoId: "panel one" }, editor)).status).toBe(200);
    expect((await byName()).get("P1")!.pseudoId).toBe("panel one");
  });
});

describe("the list of coders", () => {
  it("comes in pages, in the order the coders were made", async () => {
    // A team with a coder from the link (from before it was a team)
    await panel();
    expect((await start("p1", "pid=P1")).status).toBe(200);
    await addCoders(["anna"]);
    await addCoders(["bob"]);
    await addCoders(["carl"]);
    const all = (await coderList()).coders.map((c) => c.coder);
    expect(all).toHaveLength(4);
    const first = await coderList("?limit=2");
    expect(first.coders.map((c) => c.coder)).toEqual(all.slice(0, 2));
    expect(first.next).toBe(all[1]);
    const rest = await coderList(`?limit=2&after=${first.next}`);
    expect(rest.coders.map((c) => c.coder)).toEqual(all.slice(2));
    expect(rest.next).toBeUndefined();
    expect((await request("GET", "/coders?after=nobody12")).status).toBe(400);
  });

  it("counts the units of each coder with a set of their own: deployed, in the draft, answered and still to do", async () => {
    await createSet("anna", ["unit-1", "unit-2"], "coder_set");
    await createSet("bob", ["unit-3"], "coder_set");
    await redeploy({}, [teamSession()]);
    const anna = await signedInCoder("anna");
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
    await redeploy({}, [teamSession()]);
    await createSet("anna", ["unit-2"], "coder_set");
    expect((await byName()).get("anna")).toMatchObject({ assigned: 1, assignedDraft: 1, draftDiffers: true });
  });

  it("coders who joined by the link have no units of their own; what they answered counts", async () => {
    await panel();
    // The participant id is part of the device's key: every request carries it
    const asP1 = { "x-link-secret": "demo-secret", "x-url-params": "pid=P1" };
    const res = await send("p1", "/loop/loop_1/next", {}, asP1);
    const [unit] = ((await res.json()) as { units: { id: number }[] }).units;
    const body = JSON.stringify({ unitId: unit!.id, variables: sentiment("negative") });
    expect((await send("p1", "/variables/unit", { method: "POST", body }, asP1)).status).toBe(200);
    expect((await byName()).get("P1")).toMatchObject({
      joinedBy: "participant_id",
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

  it("says how many units no coder has, deployed and in the draft; test units aside", async () => {
    expect((await coderList()).unassigned).toEqual({ live: 3, draft: 3 });
    await createSet("anna", ["unit-1"], "coder_set");
    await createSet("overlap", ["unit-2"], "test_set");
    expect((await coderList()).unassigned).toEqual({ live: 3, draft: 1 });
    await redeploy({}, [teamSession()]);
    expect((await coderList()).unassigned).toEqual({ live: 1, draft: 1 });
    await createSet("bob", ["unit-3", "unit-1"], "coder_set");
    expect((await coderList()).unassigned).toEqual({ live: 1, draft: 0 });
  });

  it("before the first deploy there are no deployed units to count", async () => {
    await query(db, "INSERT INTO studies (name, public_id, kind) VALUES ('new', 'newstudy0001', 'crowd')");
    const res = await server.request("/api/study/2/coders", { headers: adminHeaders });
    expect(((await res.json()) as CoderList).unassigned).toEqual({ live: null, draft: 0 });
  });
});

describe("the units' coder_set", () => {
  const putSets = (names: string[]) =>
    request("PUT", "/sets/coder_set", { sets: names.map((name) => ({ name, unitIds: [] })) });

  it("names coders who sign in by id only: unknown ids (names too) are refused, listed", async () => {
    await addCoders(["anna"]);
    const anna = await coderId("anna");
    expect(await refusal(await putSets([anna, "bob", "anna"]))).toMatchObject({
      status: 400,
      code: "unknown_coders",
      error: expect.stringContaining("coders who aren't among this study's coders who sign in: bob, anna."),
    });
    expect(await refusal(await putSets(["carl"]))).toMatchObject({
      error: expect.stringContaining("a coder who isn't among this study's coders who sign in: carl."),
    });
    expect(await query(db, "SELECT name FROM unit_sets WHERE grp = 'coder_set'")).toEqual([]);
    expect((await putSets([anna])).status).toBe(200);
  });

  it("doesn't take a coder who joined by the link", async () => {
    await panel();
    expect((await start("p1", "pid=P1")).status).toBe(200);
    expect((await refusal(await putSets([(await byName()).get("P1")!.coder]))).status).toBe(400);
  });

  it("a recipe brings its coders by email address; one that names a coder it doesn't have is refused", async () => {
    const recipe = (coders: object[]) =>
      server.request("/api/study/from-recipe", {
        method: "POST",
        headers: { ...adminHeaders, "x-dev-email": "r@uni.nl", "x-dev-account-role": "researcher" },
        body: JSON.stringify({
          name: "From a recipe",
          kind: "team",
          units: [{ id: "u1", data: { text: "one" } }],
          coders,
          sets: [{ column: "coder_set", sets: [{ name: "Anna@uni.nl", units: ["u1"] }] }],
          design: { items: [] },
        }),
      });
    const refused = await recipe([]);
    expect(refused.status).toBe(400);
    expect(((await refused.json()) as { error: string }).error).toContain(
      "isn't among this study's coders who sign in: Anna@uni.nl",
    );
    const made = await recipe([{ name: "anna", email: "anna@uni.nl" }]);
    expect(made.status, await made.clone().text()).toBe(201);
    const { id } = (await made.json()) as { id: number };
    const list = (await (
      await server.request(`/api/study/${id}/coders?details=true`, { headers: adminHeaders })
    ).json()) as CoderList;
    expect(list.coders.map((c) => [c.name, c.email, c.assignedDraft])).toEqual([["anna", "anna@uni.nl", 1]]);
  });
});

describe("coders who join by the link", () => {
  const rows = () =>
    query<{ coder: string; participant_id: string | null }>(
      db,
      "SELECT coder, participant_id FROM coders ORDER BY created, participant_id",
    );

  it("every session has one: by the participant id from the link, else a new coder of its own", async () => {
    await panel();
    expect((await start("p1", "pid=P1")).status).toBe(200);
    expect((await start("p2", "pid=P2")).status).toBe(200);
    expect((await rows()).map((r) => r.participant_id)).toEqual(["P1", "P2"]);
    // Another session of a known coder: the same coder
    expect((await start("p1-phone", "pid=P1", { "x-new-session": "1" })).status).toBe(200);
    expect(await rows()).toHaveLength(2);
    expect((await byName()).get("P1")!.sessions).toBe(2);
    // A single link: every session another coder
    await singleLink();
    const anonymous = (await (await start("anonymous")).json()) as SessionResponse;
    expect(anonymous.session.coder).toMatch(ID);
    expect(anonymous.session).not.toHaveProperty("participant_id");
    expect((await start("anonymous-2")).status).toBe(200);
    expect(await rows()).toHaveLength(4);
  });

  it("a participant id that differs only in case is the same coder; it is kept as first written", async () => {
    await panel();
    const first = (await (await start("p1", "pid=Panel-7")).json()) as SessionResponse;
    expect(first.session).toMatchObject({ participant_id: "Panel-7", pseudo_id: "Panel-7" });
    const again = await start("p2", "pid=PANEL-7");
    expect(await refusal(again)).toMatchObject({ status: 409, code: "coder_has_session" });
    const session = (await (await start("p2", "pid=PANEL-7", { "x-new-session": "1" })).json()) as SessionResponse;
    expect(session.session.coder).toBe(first.session.coder);
    expect((await rows()).map((r) => r.participant_id)).toEqual(["Panel-7"]);
  });

  it("bring their details from the link: on the coder, not the session; personal ones only with details", async () => {
    const urlParams = [
      { name: "age", coderDetail: { personalData: true } },
      { name: "panel", coderDetail: { personalData: false } },
      { name: "wave", default: "1" },
    ];
    await redeploy({}, [{ ...crowdSession(undefined, { participantParam: { param: "pid" } }), urlParams }]);
    const { session } = (await (await start("p1", "pid=P1&age=34&panel=prolific")).json()) as SessionResponse;
    expect(session).toMatchObject({ wave: "1" });
    expect(Object.keys(session)).not.toContain("age");
    expect(Object.keys(session)).not.toContain("panel");
    expect((await byName()).get("P1")!.urlDetails).toEqual({ age: "34", panel: "prolific" });
    expect((await coderList()).coders[0]!.urlDetails).toEqual({ panel: "prolific" });
    // Required as any URL parameter; a known coder keeps the details they came with
    expect(await refusal(await start("p2", "pid=P2&panel=x"))).toMatchObject({
      status: 400,
      code: "url_param_missing",
    });
    const again = await start("p1-phone", "pid=P1&age=35&panel=other", { "x-new-session": "1" });
    expect(again.status).toBe(200);
    expect((await byName()).get("P1")!.urlDetails).toEqual({ age: "34", panel: "prolific" });
  });

  it("get their participant id as pseudo-ID; a random one where the participant id is personal data", async () => {
    await panel();
    expect((await start("p1", "pid=P1")).status).toBe(200);
    expect((await byName()).get("P1")!.pseudoId).toBe("P1");
    await redeploy({}, [crowdSession(undefined, { participantParam: { param: "pid", personalData: true } })]);
    expect((await start("p2", "pid=P2")).status).toBe(200);
    expect((await byName()).get("P2")!.pseudoId).toMatch(/^[a-z]+ [a-z]+ [a-z]+$/);
    // A known coder keeps the pseudo-ID they have
    expect((await byName()).get("P1")!.pseudoId).toBe("P1");
  });

  it("a participant id like the name of a coder who signs in is just a participant id", async () => {
    await addCoders(["anna"]);
    await panel();
    expect((await start("device", "pid=anna")).status).toBe(200);
    expect((await codersWithDetails()).find((c) => c.name === "anna")!.joinedBy).toBe("invited");
    expect((await codersWithDetails()).find((c) => c.participantId === "anna")!.joinedBy).toBe("participant_id");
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

describe("coders who sign in", () => {
  const session = async (device: string, secret: string, headers: Record<string, string> = {}) => {
    const res = await send(device, "/session", {}, { "x-link-secret": secret, ...headers });
    return { status: res.status, body: (await res.json()) as SessionResponse & { code?: string } };
  };
  const setUp = async () => {
    await addCoders([{ name: "anna", email: "anna@uni.nl" }, { name: "bob", email: "bob@uni.nl" }, "carl"]);
    await createSet("anna", ["unit-1"], "coder_set");
    await createSet("bob", ["unit-2"], "coder_set");
    await redeploy({}, [teamSession()]);
    return (await links()).filter((l) => !l.retiredAt)[0]!.secret;
  };

  it("are the coder whose email address the login has; an address that is only a name gets nothing", async () => {
    const secret = await setUp();
    await loggedIn("laptop", "Anna@Uni.nl");
    expect((await session("laptop", secret)).body).toMatchObject({
      session: { coder: await coderId("anna"), coder_name: "anna", email: "anna@uni.nl" },
      login: "anna@uni.nl",
    });
    // A coder whose name is an address, but who has another address to sign in with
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
  /** Coders anna and bob; anna answered a unit. */
  const setUp = async () => {
    await addCoders([
      { name: "anna", email: "anna@uni.nl" },
      { name: "bob", email: "bob@uni.nl" },
    ]);
    await createSet("anna", ["unit-1", "unit-2"], "coder_set");
    await createSet("bob", ["unit-3"], "coder_set");
    await redeploy({}, [teamSession()]);
    const anna = await signedInCoder("anna");
    const unit = (await anna.next())!;
    expect((await anna.submit(unit.id, sentiment("positive"))).status).toBe(200);
    return { anna, ids: { anna: await coderId("anna"), bob: await coderId("bob") } };
  };

  it("removes the coder with their name and email address, their sessions and answers, and logs the sessions by id", async () => {
    const { ids } = await setUp();
    const [session] = await query<{ id: number }>(db, "SELECT id FROM coder_sessions");
    expect(await remove({ coders: [ids.anna] })).toEqual({
      sessionIds: [Number(session!.id)],
      answers: 1,
      coders: [ids.anna],
    });
    expect(await query(db, "SELECT coder, email FROM coders")).toEqual([{ coder: ids.bob, email: "bob@uni.nl" }]);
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

  it("nobody signs in as them any more; the others go on", async () => {
    const { ids } = await setUp();
    await remove({ coders: [ids.anna] });
    await signIn("anna-again", "anna@uni.nl");
    const again = await send("anna-again", "/session", {}, { "x-link-secret": await studyLink() });
    expect(await refusal(again)).toMatchObject({ status: 403, code: "email_not_allowed" });
    expect((await (await signedInCoder("bob")).call("/session")).status).toBe(200);
  });

  it("the address can be given again: a new coder with a new id, without the earlier one's units or sessions", async () => {
    const { ids } = await setUp();
    await remove({ coders: [ids.anna] });
    expect((await create([{ name: "anna", email: "anna@uni.nl" }])).status).toBe(201);
    expect((await byName()).get("anna")).toMatchObject({
      email: "anna@uni.nl",
      assigned: 0,
      assignedDraft: 0,
      done: 0,
      sessions: 0,
    });
    expect(await coderId("anna")).not.toBe(ids.anna);
  });

  it("a coder made again with the name signs in as the new coder, with their units and none of the earlier answers", async () => {
    await setUp();
    await remove({ coders: [await coderId("anna")] });
    await createSet("anna", ["unit-2"], "coder_set");
    await deployDrafts();
    const anna = await signedInCoder("anna", "anna's new laptop");
    expect((await anna.session()).session.coder).toBe(await coderId("anna"));
    expect((await anna.next())!.externalId).toBe("unit-2");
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

  it("by session id: a coder who signs in stays, with their units", async () => {
    await setUp();
    const [session] = await query<{ id: number }>(db, "SELECT id FROM coder_sessions");
    expect(await remove({ sessionIds: [Number(session!.id)] })).toMatchObject({ answers: 1, coders: [] });
    expect((await byName()).get("anna")).toMatchObject({ assigned: 2, done: 0, sessions: 0, email: "anna@uni.nl" });
  });

  it("a coder who joined by the link goes with their last session", async () => {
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
    await singleLink();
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
});

describe("a team's coder without an email address", () => {
  it("keeps their answers but can't continue until the researchers set one", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await redeploy({}, [teamSession()]);
    const anna = await signedInCoder("anna");
    expect((await anna.next())?.externalId).toBe("unit-1");
    const id = await coderId("anna");
    await query(db, "UPDATE coders SET email = NULL WHERE coder = $1", [id]);
    useServer(restart());
    const refused = await anna.call("/loop/loop_1/next");
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "coder_blocked", error: expect.stringContaining("email") });
    const set = await server.request(`/api/study/1/coders/${id}`, {
      method: "PATCH",
      headers: adminHeaders,
      body: JSON.stringify({ email: "anna@example.org" }),
    });
    expect(set.status).toBe(200);
    useServer(restart());
    expect((await anna.call("/loop/loop_1/next")).status).toBe(200);
  });
});
