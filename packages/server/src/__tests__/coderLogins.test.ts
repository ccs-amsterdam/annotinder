import { describe, expect, it } from "vitest";
import type { ClaimLink, SessionResponse } from "@annotinder/contracts";
import { ensureUser } from "../shared/accounts.js";
import { createSession } from "../shared/sessions.js";
import { DEMO_PUBLIC_ID } from "../db/publicId.js";
import { query } from "./testDb.js";
import {
  accountCall,
  addCoders,
  CODER_LOGIN,
  coder,
  adminHeaders,
  coderId,
  codersWithDetails,
  createSet,
  crowdSession,
  db,
  deploySetup,
  devices,
  redeploy,
  restart,
  send,
  sentiment,
  server,
  setupPending,
  signIn,
  signedInCoder,
  studyLink,
  teamSession,
  useServer,
} from "./coderHarness.js";

// A team's coders and the logins they sign in with (docs/coder-identity.md
// §2, §5): linking by address, self sign-up and claim links. On the seeded
// demo study (three units).

const researcher = (method: string, path: string, body?: object) =>
  server.request(`/api/study/1${path}`, {
    method,
    headers: adminHeaders,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const linkOf = async (name: string) =>
  (
    await query<{ email: string; registered: boolean }>(
      db,
      `SELECT u.email, u.registered_at IS NOT NULL AS registered
     FROM coders c JOIN users u ON u.id = c.user_id WHERE c.name = $1`,
      [name],
    )
  )[0] ?? null;
const usersWith = async (email: string) => (await query(db, "SELECT id FROM users WHERE email = $1", [email])).length;
/** The device's login joins the demo study on the join screen, with the study's link (or a claim link's `token`). */
const joinStudy = async (device: string, extra: { token?: string } = {}, path: "join" | "join/check" = "join") =>
  accountCall(device, "POST", path, {
    deployment: DEMO_PUBLIC_ID,
    ...(extra.token ? { token: extra.token } : { link: await studyLink() }),
  });
const session = async (device: string, headers: Record<string, string> = {}) => {
  const res = await send(device, "/session", {}, { "x-link-secret": await studyLink(), ...headers });
  return { status: res.status, body: (await res.json()) as SessionResponse & { code?: string } };
};

describe("a team's coders are linked to logins", () => {
  it("by address when added: its account, else a shadow user that the first login takes over", async () => {
    await ensureUser(db, "anna@uni.nl");
    await addCoders([
      { name: "anna", email: "anna@uni.nl" },
      { name: "bob", email: "bob@uni.nl" },
    ]);
    expect(await linkOf("anna")).toEqual({ email: "anna@uni.nl", registered: true });
    expect(await linkOf("bob")).toEqual({ email: "bob@uni.nl", registered: false });
    expect((await codersWithDetails()).map((c) => [c.name, c.account])).toEqual([
      ["anna", "registered"],
      ["bob", "address"],
    ]);
    await signIn("bob", "bob@uni.nl");
    expect(await linkOf("bob")).toEqual({ email: "bob@uni.nl", registered: true });
    expect(await usersWith("bob@uni.nl")).toBe(1);
  });

  it("sign in by the login, not its address: a new address at the provider keeps the coder", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await redeploy({}, [teamSession()]);
    const first = await (await signedInCoder("anna")).session();
    await query(db, "UPDATE users SET email = 'a.devries@work.nl' WHERE email = 'anna@example.org'");
    devices.clear();
    useServer(restart());
    await signIn("new", "a.devries@work.nl");
    expect((await session("new")).body.session.coder).toBe(first.session.coder);
    // Her account's new address names no other coder
    const again = await researcher("POST", "/coders", { coders: [{ email: "a.devries@work.nl" }] });
    expect(again.status).toBe(409);
    expect(await again.json()).toMatchObject({ code: "coder_exists" });
  });

  it("follow the researchers' address: a new one relinks the coder and drops the old shadow user", async () => {
    await addCoders([{ name: "bob", email: "bob@uni.nl" }]);
    expect((await researcher("PATCH", `/coders/${await coderId("bob")}`, { email: "b@uni.nl" })).status).toBe(200);
    expect(await linkOf("bob")).toEqual({ email: "b@uni.nl", registered: false });
    expect(await usersWith("bob@uni.nl")).toBe(0);
  });

  it("deleting a coder drops their shadow user; the admins' list of users never shows one", async () => {
    await ensureUser(db, "anna@uni.nl");
    await addCoders([
      { name: "anna", email: "anna@uni.nl" },
      { name: "bob", email: "bob@uni.nl" },
    ]);
    const listed = await (await server.request("/api/admin/users", { headers: adminHeaders })).text();
    expect(listed).toContain("anna@uni.nl");
    expect(listed).not.toContain("bob@uni.nl");
    const ids = [await coderId("anna"), await coderId("bob")];
    expect((await researcher("POST", "/coders/delete", { coders: ids })).status).toBe(200);
    expect([await usersWith("anna@uni.nl"), await usersWith("bob@uni.nl")]).toEqual([1, 0]);
  });
  it("deleting the study drops the shadow users only its coders had", async () => {
    await ensureUser(db, "anna@uni.nl");
    await addCoders([
      { name: "anna", email: "anna@uni.nl" },
      { name: "bob", email: "bob@uni.nl" },
    ]);
    expect((await researcher("DELETE", "", { confirm: "Demo study" })).status).toBe(204);
    expect([await usersWith("anna@uni.nl"), await usersWith("bob@uni.nl")]).toEqual([1, 0]);
  });
});

describe("self sign-up", () => {
  const allow = (selfSignUp: object | null, extra: object = {}) =>
    researcher("PUT", "", { name: "Demo study", selfSignUp, ...extra });
  const setUp = async (distribution?: object, selfSignUp: object = { emailDomain: null }) => {
    await createSet("anna", ["unit-1"], "coder_set");
    await redeploy({}, [teamSession(distribution)]);
    expect((await allow(selfSignUp)).status).toBe(200);
    // A draft until deployed
    await deploySetup();
  };

  it("is off by default: a login that is no coder's gets nothing", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await redeploy({}, [teamSession()]);
    await signIn("eve", "eve@uni.nl");
    expect(await session("eve")).toMatchObject({ status: 403, body: { code: "email_not_allowed" } });
  });

  it("with units divided, starts at once: a coder with the login's address and name", async () => {
    await setUp({ mode: "divided", divide: {} });
    await signIn("eve", "Eve@Uni.nl");
    await query(db, "UPDATE users SET name = 'Eve Smit' WHERE email = 'eve@uni.nl'");
    // The join screen first: nothing is stored before Join
    expect(await session("eve")).toMatchObject({ status: 409, body: { code: "join_required" } });
    expect(await codersWithDetails()).toHaveLength(1);
    expect(await joinStudy("eve")).toMatchObject({ status: 200, body: { link: await studyLink() } });
    const started = await session("eve");
    expect(started.status).toBe(200);
    expect((await codersWithDetails()).find((c) => c.email === "eve@uni.nl")).toMatchObject({
      name: "Eve Smit",
      joinedBy: "signed_up",
      account: "registered",
    });
  });

  it("with a set per coder, joins without units until the researchers give some", async () => {
    await setUp();
    await signIn("eve", "eve@uni.nl");
    expect((await joinStudy("eve")).status).toBe(200);
    expect(await session("eve")).toMatchObject({ status: 403, body: { code: "no_units_yet" } });
    const eve = (await codersWithDetails()).find((c) => c.joinedBy === "signed_up")!;
    expect(await session("eve")).toMatchObject({ status: 403, body: { code: "no_units_yet" } });
    expect((await codersWithDetails()).filter((c) => c.joinedBy === "signed_up")).toHaveLength(1);
    await query(db, "UPDATE coders SET name = 'eve' WHERE coder = $1", [eve.coder]);
    await createSet("eve", ["unit-2"], "coder_set");
    await redeploy({}, [teamSession()]);
    expect((await session("eve")).body.session.coder).toBe(eve.coder);
  });

  it("only at its domain, up to the study's most coders, never as a coder that exists", async () => {
    await setUp({ mode: "divided", divide: {} }, { emailDomain: "*.uni.nl" });
    await signIn("out", "eve@other.nl");
    expect(await session("out")).toMatchObject({ status: 403, body: { code: "email_not_allowed" } });
    expect(await joinStudy("out")).toMatchObject({ status: 403, body: { code: "email_not_allowed" } });
    await signIn("in", "eve@fsw.uni.nl");
    expect((await joinStudy("in")).status).toBe(200);
    expect((await session("in")).status).toBe(200);

    // Anna's address, at another login: no coder is claimed by signing up
    await query(db, "UPDATE coders SET user_id = NULL, email = 'anna@fsw.uni.nl' WHERE name = 'anna'");
    await signIn("anna?", "anna@fsw.uni.nl");
    expect(await session("anna?")).toMatchObject({ status: 403, body: { code: "email_not_allowed" } });
    expect(await joinStudy("anna?")).toMatchObject({ status: 403, body: { code: "email_not_allowed" } });

    expect((await allow({ emailDomain: "*.uni.nl" }, { maxCoders: 2 })).status).toBe(200);
    await deploySetup();
    await signIn("full", "carl@fsw.uni.nl");
    expect(await joinStudy("full")).toMatchObject({ status: 403, body: { code: "study_full" } });
    expect((await codersWithDetails()).length).toBe(2);
  });

  it("is a draft: deploying applies it, and a deploy that keeps the Coders setup doesn't", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await redeploy({}, [teamSession({ mode: "divided", divide: {} })]);
    expect(await setupPending()).toBe(false);
    expect((await allow({ emailDomain: null })).status).toBe(200);
    expect(await setupPending()).toBe(true);
    await signIn("eve", "eve@uni.nl");
    expect(await joinStudy("eve")).toMatchObject({ status: 403, body: { code: "email_not_allowed" } });
    // Kept by a deploy without the Coders setup
    expect((await deploySetup(false)).setup.selfSignUp).toBeNull();
    expect(await joinStudy("eve")).toMatchObject({ status: 403, body: { code: "email_not_allowed" } });
    expect(await setupPending()).toBe(true);
    expect((await deploySetup()).setup.selfSignUp).toEqual({ emailDomain: null });
    expect(await setupPending()).toBe(false);
    expect((await joinStudy("eve")).status).toBe(200);

    // Off again: on until deployed
    expect((await allow(null)).status).toBe(200);
    await signIn("fay", "fay@uni.nl");
    await signIn("gus", "gus@uni.nl");
    expect((await joinStudy("fay")).status).toBe(200);
    await deploySetup();
    expect(await joinStudy("gus")).toMatchObject({ status: 403, body: { code: "email_not_allowed" } });
  });

  it("counts the most coders as deployed", async () => {
    await setUp({ mode: "divided", divide: {} });
    expect((await allow({ emailDomain: null }, { maxCoders: 2 })).status).toBe(200);
    // Anna, and Eve who joins while the most coders is a draft
    await signIn("eve", "eve@uni.nl");
    expect((await joinStudy("eve")).status).toBe(200);
    await signIn("fay", "fay@uni.nl");
    expect((await joinStudy("fay")).status).toBe(200);
    await deploySetup(false);
    expect(await setupPending()).toBe(true);
    await signIn("gus", "gus@uni.nl");
    expect((await joinStudy("gus")).status).toBe(200);
    expect((await deploySetup()).setup.maxCoders).toBe(2);
    await signIn("hal", "hal@uni.nl");
    expect(await joinStudy("hal")).toMatchObject({ status: 403, body: { code: "study_full" } });
    // Adding coders goes by it too
    expect((await researcher("POST", "/coders", { coders: [{ email: "ida@uni.nl" }] })).status).toBe(403);
  });

  it("is a team's: a crowd can't have it", async () => {
    await redeploy({}, [crowdSession()]);
    expect((await allow({ emailDomain: null })).status).toBe(400);
  });
});

describe("claim links", () => {
  const makeLink = async (name: string) => {
    const res = await researcher("POST", `/coders/${await coderId(name)}/claim-link`);
    expect(res.status, await res.clone().text()).toBe(200);
    return ((await res.json()) as ClaimLink).token;
  };
  const claimCall = (device: string, path: "join" | "join/check", token: string) => joinStudy(device, { token }, path);
  /** Anna, with units and without an address: she has a claim link to sign in with. */
  const setUp = async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await redeploy({}, [teamSession()]);
    await query(db, "UPDATE coders SET email = NULL, user_id = NULL WHERE name = 'anna'");
    return makeLink("anna");
  };

  it("make the login that uses it the coder, once", async () => {
    const token = await setUp();
    expect((await claimCall("anon", "join/check", token)).status).toBe(401);
    await signIn("anna", "a.devries@work.nl");
    expect(await claimCall("anna", "join/check", token)).toMatchObject({ status: 200, body: { researcherOf: null } });
    // Nothing is claimed by checking
    expect(await linkOf("anna")).toBeNull();
    const claimed = await claimCall("anna", "join", token);
    expect(claimed).toMatchObject({ status: 200, body: { link: await studyLink() } });
    expect(await linkOf("anna")).toEqual({ email: "a.devries@work.nl", registered: true });
    expect((await codersWithDetails())[0]).toMatchObject({ email: "a.devries@work.nl", account: "registered" });
    expect((await session("anna")).body.session.coder).toBe(await coderId("anna"));
    await signIn("bob", "bob@uni.nl");
    expect(await claimCall("bob", "join", token)).toMatchObject({ status: 404, body: { code: "claim_invalid" } });
  });

  it("work while new: a newer link replaces it, and none works past its days", async () => {
    const old = await setUp();
    const token = await makeLink("anna");
    await signIn("anna", "anna@uni.nl");
    expect(await claimCall("anna", "join/check", old)).toMatchObject({ status: 404, body: { code: "claim_invalid" } });
    await query(db, "UPDATE coders SET claim_expires_at = now() - interval '1 second'");
    expect(await claimCall("anna", "join", token)).toMatchObject({ status: 404, body: { code: "claim_invalid" } });
  });

  it("stop working once the coder has an account; none is made for such a coder", async () => {
    const token = await setUp();
    await researcher("PATCH", `/coders/${await coderId("anna")}`, { email: "anna@uni.nl" });
    await signIn("anna", "anna@uni.nl");
    await signIn("bob", "bob@uni.nl");
    expect(await claimCall("bob", "join", token)).toMatchObject({ status: 404, body: { code: "claim_invalid" } });
    expect((await researcher("POST", `/coders/${await coderId("anna")}/claim-link`)).status).toBe(409);
  });

  it("refuse who is a coder of the study already, or has another coder's address", async () => {
    const token = await setUp();
    await addCoders([{ name: "bob", email: "bob@uni.nl" }]);
    await signIn("bob", "bob@uni.nl");
    expect(await claimCall("bob", "join", token)).toMatchObject({ status: 409, body: { code: "coder_exists" } });
    await query(db, "UPDATE coders SET user_id = NULL WHERE name = 'bob'");
    expect(await claimCall("bob", "join", token)).toMatchObject({ status: 409, body: { code: "coder_exists" } });
    expect(await linkOf("anna")).toBeNull();
  });

  it("open as one from the study's page: the link goes to the claim page, also for who isn't signed in", async () => {
    const token = await setUp();
    const opened = (device: string) => send(device, "/session", {}, { "x-link-secret": token });
    expect(await opened("anon")).toMatchObject({ status: 409 });
    expect(await (await opened("anon")).json()).toMatchObject({ code: "claim_link" });
    // For a coder of the study it is no link: they open the study's
    await addCoders([{ name: "bob", email: "bob@uni.nl" }]);
    await signIn("bob", "bob@uni.nl");
    expect(await (await opened("bob")).json()).toMatchObject({ code: "link_not_found" });
    // Used, it is no claim link any more
    await signIn("anna", "anna@uni.nl");
    expect((await claimCall("anna", "join", token)).status).toBe(200);
    expect(await (await opened("anon")).json()).toMatchObject({ code: "auth_required" });
  });
});

describe("a device's own session", () => {
  /** Adds a login to a device, keeping its device cookie. */
  const addLogin = async (device: string, email: string) => {
    const cookies = devices.get(device)!.cookies;
    const user = await ensureUser(db, email);
    cookies.set("annotinder_session", await createSession(db, user.id, CODER_LOGIN));
  };
  const deviceClaim = async (device: string, path: "/claim" | "/claim/check") => {
    const res = await send(device, path, { method: "POST" });
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };
  /** Anna codes on her device, then loses her address and login (a coder of 0.10 who came by her personal link). */
  const setUp = async () => {
    await createSet("anna", ["unit-1", "unit-2"], "coder_set");
    await redeploy({}, [teamSession()]);
    const anna = await signedInCoder("anna");
    expect((await anna.submit((await anna.next())!.id, sentiment("positive"))).status).toBe(200);
    devices.get("anna")!.cookies.delete("annotinder_session");
    await query(db, "UPDATE coders SET email = NULL, user_id = NULL WHERE name = 'anna'");
    return anna;
  };

  it("claims its coder: the device signs in and joins, and goes on with the answers", async () => {
    const anna = await setUp();
    const before = await coderId("anna");
    const refused = await anna.call("/session");
    expect([refused.status, ((await refused.json()) as { code: string }).code]).toEqual([409, "claim_device"]);
    expect(await deviceClaim("anna", "/claim/check")).toMatchObject({ status: 401, body: { code: "auth_required" } });
    await addLogin("anna", "a.devries@work.nl");
    expect(await deviceClaim("anna", "/claim/check")).toMatchObject({ status: 200, body: { researcherOf: null } });
    expect(await linkOf("anna")).toBeNull();
    expect(await deviceClaim("anna", "/claim")).toMatchObject({ status: 200, body: { link: await studyLink() } });
    expect(await linkOf("anna")).toEqual({ email: "a.devries@work.nl", registered: true });
    const session = await anna.session();
    expect([session.session.coder, session.progress]).toMatchObject([before, expect.anything()]);
    expect((await anna.next())?.externalId).toBe("unit-2");
    // Claimed: the device claims no more
    expect((await deviceClaim("anna", "/claim")).body).toMatchObject({ code: "claim_invalid" });
  });

  it("claims only a team's coder without an address or login, never for a login that is a coder already", async () => {
    await setUp();
    await addCoders([{ name: "bob", email: "bob@uni.nl" }]);
    await addLogin("anna", "bob@uni.nl");
    expect(await deviceClaim("anna", "/claim")).toMatchObject({ status: 409, body: { code: "coder_exists" } });
    // Another device, or one without a session here, claims nothing
    await signIn("eve", "eve@uni.nl");
    expect(await deviceClaim("eve", "/claim/check")).toMatchObject({ status: 404, body: { code: "claim_invalid" } });
    // Once the researchers give her an address, she signs in with it instead
    await researcher("PATCH", `/coders/${await coderId("anna")}`, { email: "anna@uni.nl" });
    expect((await coder("anna", null).call("/session")).status).toBe(200);
    expect(await deviceClaim("anna", "/claim/check")).toMatchObject({ status: 404, body: { code: "claim_invalid" } });
  });

  it("of a crowd's coder claims nothing", async () => {
    await redeploy({}, [crowdSession()]);
    const crowd = coder("crowd", await studyLink());
    expect((await crowd.call("/session")).status).toBe(200);
    await addLogin("crowd", "eve@uni.nl");
    expect(await deviceClaim("crowd", "/claim/check")).toMatchObject({ status: 404, body: { code: "claim_invalid" } });
  });
});
