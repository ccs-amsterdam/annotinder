import { beforeEach, describe, expect, it } from "vitest";
import type { Connection, JoinCheck, TeamOverview } from "@annotinder/contracts";
import { createApiKey, ensureUser } from "../shared/accounts.js";
import { createSession } from "../shared/sessions.js";
import { DEMO_PUBLIC_ID } from "../db/publicId.js";
import { query } from "./testDb.js";
import {
  accountCall,
  addCoders,
  createSet,
  crowdSession,
  db,
  redeploy,
  send,
  server,
  signIn,
  studyLink,
  teamSession,
} from "./coderHarness.js";

// Joining a team's study on the join screen, the connections it makes, and
// what each side sees and sets (docs/coder-identity.md §5). On the seeded
// demo study, as a team with anna invited and two researchers: res (ADMIN,
// the contact person) and col (WRITE). The researchers' roles are written
// last: the development headers set up the study while it has none.

const ids = { anna: 0, res: 0, col: 0 };
/** The study's link, read while the development headers reach the study. */
let link = "";

/** A researcher's web session, with a recent login (study team changes are sensitive). */
async function webSession(email: string) {
  const user = await ensureUser(db, email);
  return createSession(db, user.id, { mfa: true, authTime: new Date(), issuer: "https://idp.test" });
}

/** A researcher's request to the researcher API with their web session. */
async function asResearcher(email: string, method: string, path: string, body?: object) {
  const res = await server.request(`/api${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      "x-annotinder": "1",
      cookie: `annotinder_session=${await webSession(email)}`,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

const session = async (device: string) => {
  const res = await send(device, "/session", {}, { "x-link-secret": link });
  return { status: res.status, body: (await res.json()) as { code?: string } };
};
const joinBody = async () => ({ deployment: DEMO_PUBLIC_ID, link: link });
const checkJoin = async (device: string) => accountCall(device, "POST", "join/check", await joinBody());
const join = async (device: string) => accountCall(device, "POST", "join", await joinBody());
const team = async (device: string) => (await accountCall(device, "GET", "team")).body as unknown as TeamOverview;
const connectionsOf = async (email: string) =>
  (await asResearcher(email, "GET", "/me/connections")).body as Connection[];

beforeEach(async () => {
  await addCoders([{ name: "anna", email: "anna@uni.nl" }], { joined: false });
  await createSet("anna", ["unit-1"], "coder_set");
  await redeploy({}, [teamSession({ mode: "divided", divide: {} })]);
  link = await studyLink();
  ids.anna = (await ensureUser(db, "anna@uni.nl")).id;
  ids.res = (await ensureUser(db, "res@uni.nl")).id;
  ids.col = (await ensureUser(db, "col@uni.nl")).id;
  await query(db, "UPDATE users SET name = 'Res Earcher' WHERE id = $1", [ids.res]);
  await query(db, "INSERT INTO roles (role, study_id, user_id) VALUES ('ADMIN', 1, $1), ('WRITE', 1, $2)", [
    ids.res,
    ids.col,
  ]);
  await query(db, "UPDATE studies SET contact_user_id = $1 WHERE id = 1", [ids.res]);
  await signIn("anna", "anna@uni.nl");
});

describe("the join screen", () => {
  it("comes first for an invited coder: nothing is stored until they join", async () => {
    expect(await session("anna")).toMatchObject({ status: 409, body: { code: "join_required" } });
    const check = (await checkJoin("anna")).body as unknown as JoinCheck;
    expect(check).toEqual({
      title: null,
      researcherOf: null,
      researchers: [
        { name: "Res Earcher", email: "res@uni.nl", contact: true, studies: 0 },
        { name: null, email: "col@uni.nl", contact: false, studies: 0 },
      ],
    });
    expect(await query(db, "SELECT joined_at FROM coders")).toEqual([{ joined_at: null }]);
    expect(await query(db, "SELECT * FROM connections")).toEqual([]);
    expect(await query(db, "SELECT id FROM coder_sessions")).toEqual([]);

    expect((await join("anna")).status).toBe(200);
    expect((await session("anna")).status).toBe(200);
    // Connected with both researchers, who share the study with her now
    expect((await connectionsOf("res@uni.nl")).map((c) => [c.email, c.studies])).toEqual([
      ["anna@uni.nl", 1],
      ["col@uni.nl", 1],
    ]);
    expect((await team("anna")).studies).toMatchObject([
      {
        deployment: DEMO_PUBLIC_ID,
        leftAt: null,
        deletion: null,
        researchers: [{ email: "res@uni.nl", contact: true }, { email: "col@uni.nl" }],
      },
    ]);
  });

  it("is refused to a login that may not join, and to one without a login", async () => {
    await signIn("eve", "eve@uni.nl");
    expect(await checkJoin("eve")).toMatchObject({ status: 403, body: { code: "email_not_allowed" } });
    expect((await accountCall("nobody", "POST", "join/check", await joinBody())).status).toBe(401);
  });

  it("lets a researcher of the study join as a coder, or preview it", async () => {
    await signIn("res", "res@uni.nl");
    expect(await session("res")).toMatchObject({ status: 409, body: { code: "join_required" } });
    expect((await checkJoin("res")).body).toMatchObject({ researcherOf: 1 });
    expect((await join("res")).status).toBe(200);
    expect(await query(db, "SELECT joined_by FROM coders WHERE user_id = $1", [ids.res])).toEqual([
      { joined_by: "signed_up" },
    ]);
  });

  it("doesn't let a role for an email domain join, nor connect it", async () => {
    await query(db, "INSERT INTO roles (role, study_id, email_domain) VALUES ('READ', 1, 'uni.nl')");
    await signIn("eve", "eve@uni.nl");
    expect(await checkJoin("eve")).toMatchObject({ status: 403, body: { code: "email_not_allowed" } });
    await join("anna");
    expect(await query(db, "SELECT count(*)::int AS n FROM connections")).toEqual([{ n: 3 }]);
  });
});

describe("a role the safeguards turned off", () => {
  it("joins no one, shows on no join screen and connects no one", async () => {
    // col's invitation was older than 3 months when the address first logged in: perhaps someone else's now
    await query(db, "UPDATE roles SET granted_at = now() - interval '1 year' WHERE user_id = $1", [ids.col]);
    expect((await checkJoin("anna")).body).toMatchObject({ researchers: [{ email: "res@uni.nl" }] });
    await join("anna");
    expect(await query(db, "SELECT count(*)::int AS n FROM connections")).toEqual([{ n: 1 }]);
  });
});

describe("connections", () => {
  beforeEach(async () => {
    await join("anna");
  });

  it("stay when the coder leaves, but name them only while they share a study, or always if they say so", async () => {
    expect((await accountCall("anna", "POST", `team/${DEMO_PUBLIC_ID}/leave`, { deleteData: false })).status).toBe(204);
    expect(await session("anna")).toMatchObject({ status: 403, body: { code: "coder_left" } });
    const anna = (await connectionsOf("res@uni.nl")).find((c) => c.userId === ids.anna);
    expect(anna).toMatchObject({ name: null, email: null, studies: 0 });
    expect((await accountCall("anna", "PUT", "team/settings", { detailsShown: "always" })).status).toBe(200);
    expect((await connectionsOf("res@uni.nl")).find((c) => c.userId === ids.anna)).toMatchObject({
      email: "anna@uni.nl",
    });
    expect((await team("anna")).studies[0]).toMatchObject({ leftAt: expect.any(String), deletion: null });
  });

  it("are made when a user gets a role, with the study's coders who joined", async () => {
    const users = [
      { email: "res@uni.nl", role: "ADMIN" },
      { email: "col@uni.nl", role: "WRITE" },
      { email: "dan@uni.nl", role: "READ" },
    ];
    await ensureUser(db, "dan@uni.nl");
    expect((await asResearcher("res@uni.nl", "PUT", "/study/1/users", { users })).status).toBe(204);
    expect((await connectionsOf("dan@uni.nl")).map((c) => c.email).sort()).toEqual([
      "anna@uni.nl",
      "col@uni.nl",
      "res@uni.nl",
    ]);
  });

  it("carry the researcher's own tags, never with a key", async () => {
    const put = (userId: number, tags: string[]) =>
      asResearcher("res@uni.nl", "PUT", `/me/connections/${userId}/tags`, { tags });
    expect(await put(ids.anna, ["coder", "spring", "coder"])).toMatchObject({
      status: 200,
      body: { tags: ["coder", "spring"] },
    });
    expect((await connectionsOf("res@uni.nl")).find((c) => c.userId === ids.anna)?.tags).toEqual(["coder", "spring"]);
    // Only the researcher's own
    expect((await connectionsOf("col@uni.nl")).find((c) => c.userId === ids.anna)?.tags).toEqual([]);
    const stranger = await ensureUser(db, "x@uni.nl");
    expect((await put(stranger.id, ["x"])).status).toBe(404);
    const { key } = await createApiKey(db, ids.res, { label: "test" });
    const res = await server.request("/api/me/connections", { headers: { authorization: `Bearer ${key}` } });
    expect(res.status).toBe(403);
  });
});

describe("leaving and asking for deletion", () => {
  it("asks the researchers to delete the coder's sessions, and shows when it is done", async () => {
    await join("anna");
    expect((await session("anna")).status).toBe(200);
    expect((await accountCall("anna", "POST", `team/${DEMO_PUBLIC_ID}/leave`, { deleteData: true })).status).toBe(204);
    expect(await query(db, "SELECT deletion_request IS NOT NULL AS asked FROM coder_sessions")).toEqual([
      { asked: true },
    ]);
    expect((await team("anna")).studies[0]).toMatchObject({ deletion: "requested" });
    await query(db, "DELETE FROM coders WHERE user_id = $1", [ids.anna]);
    expect((await team("anna")).studies[0]).toMatchObject({ deletion: "done", joinedAt: null });
  });

  it("is only for a study the coder joined", async () => {
    expect((await accountCall("anna", "POST", `team/${DEMO_PUBLIC_ID}/leave`, { deleteData: false })).status).toBe(404);
  });
});

describe("the contact person", () => {
  it("keeps a role: removing it is refused until another is chosen", async () => {
    const users = [{ email: "col@uni.nl", role: "ADMIN" }];
    expect(await asResearcher("res@uni.nl", "PUT", "/study/1/users", { users })).toMatchObject({
      status: 400,
      body: { code: "contact_without_role" },
    });
    const study = (await asResearcher("res@uni.nl", "GET", "/study/1")).body as { name: string };
    const settings = (contactUserId: number) =>
      asResearcher("res@uni.nl", "PUT", "/study/1", { name: study.name, contactUserId });
    expect((await settings(ids.anna)).status).toBe(400);
    expect((await settings(ids.col)).status).toBe(200);
    expect((await asResearcher("res@uni.nl", "PUT", "/study/1/users", { users })).status).toBe(204);
  });
});

describe("a crowd", () => {
  it("connects no one", async () => {
    await query(db, "DELETE FROM roles WHERE study_id = 1");
    await redeploy({}, [crowdSession()]);
    await query(db, "INSERT INTO roles (role, study_id, user_id) VALUES ('ADMIN', 1, $1)", [ids.res]);
    const res = await send("anna", "/session", {}, { "x-link-secret": link, "x-anonymous-start": "1" });
    expect(res.status).toBe(200);
    expect(await query(db, "SELECT * FROM connections")).toEqual([]);
  });
});
