import { describe, expect, it } from "vitest";
import type { CoderProgress, CoderUnitResponse, SessionDevice, SessionResponse } from "@annotinder/contracts";
import { PUBLIC_LINK_RULES, query } from "./testDb.js";
import { DEMO_PUBLIC_ID } from "../db/publicId.js";
import { createApp } from "../app.js";
import { DbStore } from "../runtime/dbStore.js";
import { ensureUser } from "../shared/accounts.js";
import { createSession } from "../shared/sessions.js";

import { SESSION_COOKIE } from "../researcher/login.js";
import {
  adminHeaders,
  db,
  server,
  storeCalls,
  restart,
  devices,
  send,
  coder,
  sentiment,
  demo,
  redeploy,
  listOf,
  crowdSession,
  teamSession,
  addCoders,
  createSet,
  useServer,
  forgetStoreCalls,
  CODER_LOGIN,
  signIn,
  signedInCoder,
  quit,
  requestDeletion,
} from "./coderHarness.js";

describe("quitting and deleting a coder's data", () => {
  it("lets a coder quit and ask for deletion with the session's deletion key; the researcher deletes later, then now, and the deletion is logged", async () => {
    await redeploy({}, [crowdSession(undefined, { participantParam: { param: "participant" } })]);
    const link = { "x-link-secret": "demo-secret", "x-url-params": "participant=P77" };
    const unit = (
      (await (await send("quitter", "/loop/loop_1/next", {}, link)).json()) as { units: CoderUnitResponse[] }
    ).units[0];
    expect(
      (
        await send(
          "quitter",
          "/variables/unit",
          { method: "POST", body: JSON.stringify({ unitId: unit.id, variables: sentiment("positive") }) },
          link,
        )
      ).status,
    ).toBe(200);

    // Quitting ends the session and gives its deletion key: nothing is asked yet
    const key = await quit("quitter", link);
    expect(key.length).toBeGreaterThanOrEqual(16);
    const quitted = (await (await send("quitter", "/session", {}, link)).json()) as SessionResponse;
    expect(quitted.ended).toMatchObject({ outcome: "quit" });
    expect(quitted.deletionRequest).toBeNull();
    expect((await send("quitter", "/loop/loop_1/next", {}, link)).status).toBe(409);
    // The same key again, also for a session that ended before
    expect(await quit("quitter", link)).toBe(key);

    // With the key, from any device, without a session: the deletion request
    const unknown = await requestDeletion("not-a-key-of-any-session");
    expect(unknown.status).toBe(404);
    expect(await unknown.json()).toMatchObject({ code: "deletion_key_invalid" });
    expect((await requestDeletion(key)).status).toBe(204);
    const ended = (await (await send("quitter", "/session", {}, link)).json()) as SessionResponse;
    const session = { coder: ended.session.coder };
    expect(ended.deletionRequest).toMatchObject({ at: expect.any(String) });

    const listed = async () => ((await listOf("sessions")) as CoderProgress[]).find((c) => c.coder === session.coder);
    const before = (await listed())!;
    expect(before.deletionRequest).toMatchObject({ at: expect.any(String) });
    expect(
      (
        await server.request(`/api/study/1/sessions/${before.id}/deletion-request/postpone`, {
          method: "POST",
          headers: adminHeaders,
        })
      ).status,
    ).toBe(204);
    expect((await listed())!.deletionRequest).toMatchObject({ postponedAt: expect.any(String) });

    const del = await server.request("/api/study/1/coders/delete", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ coders: [session.coder], participantIds: "hash" }),
    });
    expect(await del.json()).toEqual({ sessionIds: [before.id], answers: 1, coders: [session.coder] });
    expect(await listed()).toBeUndefined();
    const log = (await (await server.request("/api/study/1/coders/deletions", { headers: adminHeaders })).json()) as {
      deletions: unknown[];
    };
    expect(log.deletions).toEqual([
      expect.objectContaining({
        sessionId: before.id,
        coder: session.coder,
        participantId: null,
        participantIdHash: expect.stringMatching(/^[0-9a-f]{64}$/),
        requestedAt: expect.any(String),
        deletedAt: expect.any(String),
        answers: 1,
      }),
    ]);
    expect((await query(db, "SELECT 1 FROM annotation_values WHERE session_id = $1", [before.id])).length).toBe(0);
    // Nothing matches: nothing deleted
    const none = await server.request("/api/study/1/coders/delete", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ coders: ["nobody12"] }),
    });
    expect(await none.json()).toEqual({ sessionIds: [], answers: 0, coders: [] });
  });
});

describe("coder login", () => {
  /** A device logged in as this email (the researcher login's session cookie). */
  async function loggedIn(device: string, email: string) {
    const user = await ensureUser(db, email);
    devices.set(device, {
      cookies: new Map([["annotinder_session", await createSession(db, user.id, CODER_LOGIN)]]),
      linkSecret: null,
    });
  }
  const session = async (device: string, secret: string | null, headers: Record<string, string> = {}) => {
    const res = await send(device, "/session", {}, { ...(secret ? { "x-link-secret": secret } : {}), ...headers });
    return { status: res.status, body: (await res.json()) as SessionResponse & { code?: string } };
  };
  /** Coders sign in: anna, with the address a@example.org and a unit. */
  async function codersSignIn() {
    await addCoders([{ name: "anna", email: "a@example.org" }]);
    await createSet("anna", ["unit-1"], "coder_set");
    await redeploy({}, [teamSession()]);
  }

  it("where coders sign in: the email is linked once; another device finds the session by logging in", async () => {
    await codersSignIn();
    const secret = "demo-secret";
    expect(await session("anonymous", secret)).toMatchObject({ status: 401, body: { code: "auth_required" } });

    await loggedIn("phone", "a@example.org");
    const phone = await session("phone", secret);
    expect(phone).toMatchObject({ status: 200, body: { login: "a@example.org" } });
    expect(devices.get("phone")!.cookies.has("annotinder_device")).toBe(true);
    // After that the device cookie alone is the session: logging out doesn't matter
    devices.get("phone")!.cookies.delete("annotinder_session");
    expect((await session("phone", secret)).body.sessionId).toBe(phone.body.sessionId);

    // Another device, without the link: the login finds the session, and the device joins it
    await loggedIn("laptop", "A@example.org");
    expect((await session("laptop", null)).body.sessionId).toBe(phone.body.sessionId);
    devices.get("laptop")!.cookies.delete("annotinder_session");
    expect((await session("laptop", null)).body.sessionId).toBe(phone.body.sessionId);
    // Signing in is the way to another device: no continue link
    expect((await send("phone", "/continue")).status).toBe(403);
    // Also after a restart (the study isn't in memory): the login's session shows the request belongs here
    useServer(restart());
    await loggedIn("desktop", "a@example.org");
    expect((await session("desktop", null)).body.sessionId).toBe(phone.body.sessionId);
    // A login without a session in the study shows nothing
    useServer(restart());
    await loggedIn("stranger", "b@example.org");
    expect(await session("stranger", null)).toMatchObject({ status: 404, body: { code: "link_not_found" } });

    const coders = (await listOf("sessions")) as CoderProgress[];
    expect(coders.find((c) => c.id === phone.body.sessionId)?.email).toBe("a@example.org");
  });

  it("reads a coder's login as a researcher's: changes are activity, reading isn't, and it ends without", async () => {
    const user = await ensureUser(db, "e@example.org");
    const cookie = await createSession(db, user.id, CODER_LOGIN);
    const headers = { "content-type": "application/json", "x-annotinder": "1", cookie: `${SESSION_COOKIE}=${cookie}` };
    const home = async () => (await server.request("/api/coder/sessions", { headers })).status;
    const idle = (minutes: number) =>
      query(db, "UPDATE sessions SET last_active_at = now() - make_interval(mins => $1)", [minutes]);
    await idle(20);
    expect(await home()).toBe(200);
    // Saving settings is activity: 20 minutes later the login is still there (40 without)
    const settings = await server.request("/api/coder/settings", { method: "PUT", headers, body: "{}" });
    expect(settings.status).toBe(200);
    await query(db, "UPDATE sessions SET last_active_at = last_active_at - interval '20 minutes'");
    expect(await home()).toBe(200);
    await idle(31);
    expect(await home()).toBe(401);
  });
});

describe("a login in the browser, on a link without sign-in", () => {
  const ANONYMOUS = { "x-link-secret": "demo-secret", "x-anonymous-start": "1" };
  /** A browser logged in as a researcher. */
  async function researcherBrowser(device: string) {
    const user = await ensureUser(db, "researcher@example.org");
    devices.set(device, {
      cookies: new Map([[SESSION_COOKIE, await createSession(db, user.id, CODER_LOGIN)]]),
      linkSecret: null,
    });
  }
  const emails = async () =>
    (await query<{ email: string | null }>(db, "SELECT email FROM coder_sessions ORDER BY id")).map((s) => s.email);

  it("is told first that they take part anonymously (409 anonymous_start); it isn't stored on the session", async () => {
    await researcherBrowser("office");
    const opened = coder("office");
    // Nothing starts until they choose to
    const asked = await opened.call("/session");
    expect(asked.status).toBe(409);
    expect(await asked.json()).toMatchObject({ code: "anonymous_start", email: "researcher@example.org" });
    expect(await emails()).toEqual([]);
    const started = await send("office", "/session", {}, ANONYMOUS);
    expect(started.status).toBe(200);
    const first = (await started.json()) as SessionResponse;
    expect(first).toMatchObject({ login: null, signIn: "none", joinedBy: "public" });
    // Not asked again on the device, nor is the login stored on a later request
    expect((await opened.session()).login).toBeNull();
    // Another of their devices has its own session
    await researcherBrowser("home");
    const home = (await (await send("home", "/session", {}, ANONYMOUS)).json()) as SessionResponse;
    expect(home.sessionId).not.toBe(first.sessionId);
    expect(await emails()).toEqual([null, null]);
    // The coders are nobody's address either
    expect(
      await query(db, "SELECT DISTINCT email, joined_by FROM coders WHERE coder = ANY($1)", [
        [first.session.coder, home.session.coder],
      ]),
    ).toEqual([{ email: null, joined_by: "public" }]);
  });

  it("doesn't join a second panel link's session to the first", async () => {
    await redeploy({}, [crowdSession(undefined, { participantParam: { param: "PID" } })]);
    await researcherBrowser("shared");
    const open = async (pid: string) =>
      (await (
        await send("shared", "/session", {}, { ...ANONYMOUS, "x-url-params": `PID=${pid}` })
      ).json()) as SessionResponse;
    const one = await open("p1");
    const two = await open("p2");
    expect(two.sessionId).not.toBe(one.sessionId);
    expect([one.session.participant_id, two.session.participant_id]).toEqual(["p1", "p2"]);
    expect((await open("p1")).sessionId).toBe(one.sessionId);
    expect(await emails()).toEqual([null, null]);
  });

  it("is no way to sign in on another study's link", async () => {
    await query(db, "INSERT INTO studies (name, public_id, kind) VALUES ('other', 'bbbbbbbbbbbb', 'crowd')");
    await query(db, "INSERT INTO links (study_id, label, secret) VALUES (2, 'x', 'other-secret')");
    const c = coder("mixed");
    const mine = await c.session();
    await researcherBrowser("mixed-login");
    devices.get("mixed")!.cookies.set(SESSION_COOKIE, devices.get("mixed-login")!.cookies.get(SESSION_COOKIE)!);
    const res = await send("mixed", "/session", {}, { "x-link-secret": "other-secret", "x-use-login": "1" });
    expect(((await res.json()) as SessionResponse).sessionId).toBe(mine.sessionId);
    expect(await emails()).toEqual([null]);
  });
});

describe("a researcher of the study on its link without sign-in", () => {
  /** A browser logged in as `email`, with a role in study 1 unless `role` is false. */
  async function researcher(device: string, email = "researcher@example.org", role = true) {
    await signIn(device, email);
    if (role)
      await query(db, "INSERT INTO roles (role, study_id, user_id) SELECT 'READ', 1, id FROM users WHERE email = $1", [
        email,
      ]);
  }
  const marked = async () =>
    await query<{ researcher: boolean; email: string | null }>(
      db,
      "SELECT researcher, email FROM coder_sessions ORDER BY id",
    );

  it("is asked first (409 researcher_link, with the study for its preview); coding anyway marks the session", async () => {
    await researcher("office");
    const asked = await coder("office").call("/session");
    expect(asked.status).toBe(409);
    expect(await asked.json()).toMatchObject({ code: "researcher_link", studyId: 1 });
    expect(await marked()).toEqual([]);

    const anyway = await send("office", "/session", {}, { "x-link-secret": "demo-secret", "x-researcher-codes": "1" });
    expect(anyway.status).toBe(200);
    expect(((await anyway.json()) as SessionResponse).login).toBeNull();
    // The session is a researcher's, without their address; the device isn't asked again
    expect(await marked()).toEqual([{ researcher: true, email: null }]);
    expect((await coder("office").call("/session")).status).toBe(200);
    // The sessions list shows it (as the researcher: the study has a user role now)
    const headers = { ...adminHeaders, "x-dev-role": "READ", "x-dev-email": "researcher@example.org" };
    const listed = (await (await server.request("/api/study/1/sessions", { headers })).json()) as {
      sessions: CoderProgress[];
    };
    expect(listed.sessions.map((s) => s.researcher)).toEqual([true]);
  });

  it("isn't asked of a login without a role in the study (that one takes part anonymously), or of coders", async () => {
    await researcher("stranger", "someone@example.org", false);
    const asked = await coder("stranger").call("/session");
    expect(await asked.json()).toMatchObject({ code: "anonymous_start", email: "someone@example.org" });
    const headers = { "x-link-secret": "demo-secret", "x-anonymous-start": "1" };
    expect((await send("stranger", "/session", {}, headers)).status).toBe(200);
    expect((await coder("plain").call("/session")).status).toBe(200);
    expect(await marked()).toEqual([
      { researcher: false, email: null },
      { researcher: false, email: null },
    ]);
    expect(((await listOf("sessions")) as CoderProgress[]).map((s) => s.researcher)).toEqual([false, false]);
  });

  it("isn't asked on a device that has a session already", async () => {
    const c = coder("lab");
    await c.session();
    await researcher("lab-login");
    devices.get("lab")!.cookies.set(SESSION_COOKIE, devices.get("lab-login")!.cookies.get(SESSION_COOKIE)!);
    expect((await c.call("/session")).status).toBe(200);
    expect(await marked()).toEqual([{ researcher: false, email: null }]);
  });

  it("isn't asked where coders sign in: there the researcher is a coder if their address is", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await redeploy({}, [teamSession()]);
    const anna = await signedInCoder("anna");
    await query(db, "INSERT INTO roles (role, study_id, user_id) SELECT 'ADMIN', 1, id FROM users WHERE email = $1", [
      "anna@example.org",
    ]);
    expect((await anna.call("/session")).status).toBe(200);
    expect(await marked()).toEqual([{ researcher: false, email: "anna@example.org" }]);
  });
});

describe("sessions across devices", () => {
  /** The session's continue link, as a device sees it (`path`: `/continue/new` for a new one). */
  const continueLink = async (name: string, path = "/continue") =>
    ((await (await send(name, path, { method: path === "/continue" ? "GET" : "POST" })).json()) as { token: string })
      .token;
  const redeem = (name: string, token: string, headers: Record<string, string> = {}) =>
    send(name, "/continue/redeem", { method: "POST", body: JSON.stringify({ token }) }, headers);
  const devicesOf = async (name: string) =>
    ((await (await send(name, "/devices")).json()) as { devices: SessionDevice[] }).devices;

  it("continues a session on other devices with its continue link, more than once", async () => {
    const phone = coder("phone");
    const unit = await phone.next();
    await phone.submit(unit!.id, demo("neutral"));

    const token = await continueLink("phone");
    expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(await continueLink("phone")).toBe(token);
    // The link carries no secret: each device gets a device cookie for that
    for (const device of ["laptop", "tablet"]) {
      const redeemed = await redeem(device, token);
      expect(redeemed.status).toBe(200);
      expect(await redeemed.json()).toEqual({});
      expect((await coder(device, null).session()).progress[0].doneUnitIds).toEqual([unit!.id]);
    }
    // Each device sees all three, itself as the current one
    const listed = await devicesOf("laptop");
    expect(listed.map((device) => device.current)).toEqual([false, true, false]);
    expect(listed[0]).toMatchObject({ id: expect.any(Number), created: expect.any(String) });
    expect((await devicesOf("phone")).map((device) => device.current)).toEqual([true, false, false]);
  });

  it("a new continue link stops the old one", async () => {
    await coder("phone").session();
    const old = await continueLink("phone");
    const made = await continueLink("phone", "/continue/new");
    expect(made).not.toBe(old);
    expect(await continueLink("phone")).toBe(made);
    const refused = await redeem("laptop", old);
    expect(refused.status).toBe(404);
    expect(await refused.json()).toMatchObject({ code: "continue_invalid" });
    expect((await redeem("laptop", made)).status).toBe(200);
  });

  it("removes another device from the session, not the current one or another session's", async () => {
    await coder("phone").session();
    expect((await redeem("laptop", await continueLink("phone"))).status).toBe(200);
    const [phoneDevice, laptopDevice] = await devicesOf("phone");

    const own = await send("phone", `/devices/${phoneDevice!.id}`, { method: "DELETE" });
    expect(own.status).toBe(400);
    expect(await own.json()).toMatchObject({ code: "device_current" });
    await coder("stranger").session();
    const [strangerDevice] = await devicesOf("stranger");
    expect((await send("phone", `/devices/${strangerDevice!.id}`, { method: "DELETE" })).status).toBe(404);

    expect((await send("phone", `/devices/${laptopDevice!.id}`, { method: "DELETE" })).status).toBe(204);
    expect(await devicesOf("phone")).toEqual([expect.objectContaining({ id: phoneDevice!.id, current: true })]);
    // The laptop has no session here any more: without a link it gets nothing
    expect(await (await send("laptop", "/session")).json()).toMatchObject({ code: "link_not_found" });
    // Its answers still name the device
    expect((await query(db, "SELECT key_hash FROM session_devices WHERE id = $1", [laptopDevice!.id]))[0]).toEqual({
      key_hash: null,
    });
  });

  it("a device that continued is one device, also when it comes back with the participant's link", async () => {
    await redeploy({}, [crowdSession(undefined, { participantParam: { param: "participant" } })]);
    const link = { "x-link-secret": "demo-secret", "x-url-params": "participant=P5" };
    const started = (await (await send("phone", "/session", {}, link)).json()) as SessionResponse;
    const token = ((await (await send("phone", "/continue", {}, link)).json()) as { token: string }).token;
    expect((await redeem("laptop", token)).status).toBe(200);

    // Without the participant id (the continue link has none), and with the participant's link
    for (const headers of [{}, link]) {
      const res = await send("laptop", "/session", {}, headers);
      expect(((await res.json()) as SessionResponse).sessionId).toBe(started.sessionId);
    }
    const listed = ((await (await send("phone", "/devices", {}, link)).json()) as { devices: SessionDevice[] }).devices;
    expect(listed).toHaveLength(2);
    // Removed, the laptop is a new device for the participant's link: both its keys are gone
    expect((await send("phone", `/devices/${listed[1]!.id}`, { method: "DELETE" }, link)).status).toBe(204);
    expect(await (await send("laptop", "/session", {}, link)).json()).toMatchObject({ code: "coder_has_session" });
  });

  it("never resumes a participant's session from a link alone", async () => {
    await redeploy({}, [crowdSession(undefined, { participantParam: { param: "participant" } })]);
    const secret = "demo-secret";
    const link = { "x-link-secret": secret, "x-url-params": "participant=P123" };

    const first = await send("device-1", "/session", {}, link);
    expect(first.status).toBe(200);
    const firstCoder = ((await first.json()) as SessionResponse).sessionId;

    // Same participant link on a new device: explained refusal, not a resumed session.
    const second = await send("device-2", "/session", {}, link);
    expect(second.status).toBe(409);
    expect(await second.json()).toMatchObject({ code: "coder_has_session" });

    // Confirmed: a new, separate session with the same participant id.
    const confirmed = await send("device-2", "/session", {}, { ...link, "x-new-session": "1" });
    expect(confirmed.status).toBe(200);
    const secondCoder = ((await confirmed.json()) as SessionResponse).sessionId;
    expect(secondCoder).not.toBe(firstCoder);
    const rows = await query(
      db,
      "SELECT s.id FROM coder_sessions s JOIN coders c ON c.study_id = s.study_id AND c.coder = s.coder WHERE c.participant_id = 'P123'",
    );
    expect(rows).toHaveLength(2);

    // and that device keeps its new session
    const reload = await send("device-2", "/session", {}, link);
    expect(((await reload.json()) as SessionResponse).sessionId).toBe(secondCoder);

    // A revoked link starts no new sessions, also not for a known participant; existing ones go on.
    await query(db, "UPDATE links SET revoked_at = now() WHERE secret = $1", [secret]);
    const refused = await send("device-3", "/session", {}, { ...link, "x-new-session": "1" });
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "link_revoked" });
    expect((await send("device-2", "/session", {}, link)).status).toBe(200);
  });

  it("starts one session for a device whose first requests come at once", async () => {
    // Both requests have looked for the device's session (there is none) before either starts one
    let bothLooked!: () => void;
    const looked = new Promise<void>((resolve) => (bothLooked = resolve));
    let waiting = 0;
    const first = () =>
      new DbStore(db, 1).resolveCoder({
        coderKey: "one-browser",
        linkSecret: "demo-secret",
        sessionRules: PUBLIC_LINK_RULES,
        login: async () => {
          if (++waiting === 2) bothLooked();
          await looked;
          return null;
        },
      });
    const [a, b] = await Promise.all([first(), first()]);
    expect(b.coder.sessionId).toBe(a.coder.sessionId);
    expect(await query(db, "SELECT id FROM coder_sessions")).toHaveLength(1);
    expect(await query(db, "SELECT uses FROM links WHERE secret = 'demo-secret'")).toEqual([{ uses: 1 }]);
  });

  it("gives one coder id at most five sessions, however many are asked for", async () => {
    await redeploy({}, [crowdSession(undefined, { participantParam: { param: "participant" } })]);
    const start = (device: string, participant = "P123") =>
      send(
        device,
        "/session",
        {},
        { "x-link-secret": "demo-secret", "x-url-params": `participant=${participant}`, "x-new-session": "1" },
      );
    for (let i = 1; i <= 5; i++) expect((await start(`device-${i}`)).status).toBe(200);
    const sixth = await start("device-6");
    expect(sixth.status).toBe(403);
    expect(await sixth.json()).toMatchObject({ code: "coder_session_limit" });
    // Also not on a device that has one of the five
    expect((await start("device-1")).status).toBe(403);
    expect(
      await query(
        db,
        "SELECT s.id FROM coder_sessions s JOIN coders c ON c.study_id = s.study_id AND c.coder = s.coder WHERE c.participant_id = 'P123'",
      ),
    ).toHaveLength(5);
    // Their sessions go on, and other coders start as before
    expect((await send("device-1", "/session", {}, { "x-url-params": "participant=P123" })).status).toBe(200);
    expect((await start("device-6", "P456")).status).toBe(200);
  });

  it("limits new sessions per address, whatever device cookie is sent; sessions that exist go on", async () => {
    const app = createApp(db, { secret: "test-secret", devMode: true, rateLimits: { newSessions: 3 } });
    const open = (device: string, secret = "demo-secret") =>
      app.request(`/api/d/${DEMO_PUBLIC_ID}/session`, {
        headers: { "x-annotinder": "1", "x-link-secret": secret, cookie: `annotinder_device=${device}` },
      });
    for (const device of ["made-up-1", "made-up-2", "made-up-3"]) expect((await open(device)).status).toBe(200);
    const fourth = await open("made-up-4");
    expect(fourth.status).toBe(429);
    expect(await fourth.json()).toMatchObject({ code: "rate_limited" });
    expect(await query(db, "SELECT id FROM coder_sessions")).toHaveLength(3);
    // A device with a session isn't counted
    for (let i = 0; i < 5; i++) expect((await open("made-up-1")).status).toBe(200);
  });

  it("counts guessed links as new sessions", async () => {
    const app = createApp(db, { secret: "test-secret", devMode: true, rateLimits: { newSessions: 3 } });
    const guess = (deploymentId: string, n: number) =>
      app.request(`/api/d/${deploymentId}/session`, {
        headers: { "x-annotinder": "1", "x-link-secret": `guess-${n}` },
      });
    // The study not loaded yet, then loaded
    for (let n = 1; n <= 3; n++) expect((await guess(DEMO_PUBLIC_ID, n)).status).toBe(404);
    expect((await guess(DEMO_PUBLIC_ID, 4)).status).toBe(429);
    expect((await guess("aaaaaaaaaaaa", 5)).status).toBe(429);
  });

  it("refuses sessions without a login when the invitation requires sign-in", async () => {
    await addCoders([{ name: "anna", email: "a@example.org" }]);
    await createSet("anna", ["unit-1"], "coder_set");
    await redeploy({}, [teamSession()]);
    const res = await send("login", "/session", {}, { "x-link-secret": "demo-secret" });
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ code: "auth_required" });
  });
});

describe("the coder home", () => {
  it("summarizes this device's session in a deployment, never another device's, and never starts one", async () => {
    const c = coder("home");
    const unit = (await c.next())!;
    expect((await c.submit(unit.id, demo("positive"))).status).toBe(200);
    const summary = await send("home", "/summary");
    expect(summary.status).toBe(200);
    // The deployed design's public title, never the study's name (which is private)
    const first = (await summary.json()) as { title: unknown };
    expect(first).toMatchObject({ deployment: DEMO_PUBLIC_ID, title: "A tour of AnnoTinder", ended: null, units: 1 });
    expect(JSON.stringify(first)).not.toContain(
      (await query<{ name: string }>(db, "SELECT name FROM studies WHERE id = 1"))[0].name,
    );
    // Without one: none
    await query(
      db,
      "UPDATE design_versions SET public = NULL WHERE id = (SELECT design_version_id FROM deployments WHERE study_id = 1)",
    );
    expect(await (await send("home", "/summary")).json()).toMatchObject({ title: null });
    // Another device: no session here (and asking doesn't make one)
    expect((await send("elsewhere", "/summary")).status).toBe(404);
    const elsewhere = coder("elsewhere");
    await elsewhere.session();
    expect(await (await send("elsewhere", "/summary")).json()).toMatchObject({ units: 0 });
  });

  it("lists a signed-in coder's sessions, by their login's email, on any device", async () => {
    await addCoders([{ name: "anna", email: "coder@uni.nl" }]);
    await createSet("anna", ["unit-1"], "coder_set");
    await redeploy({}, [teamSession()]);
    const user = await ensureUser(db, "coder@uni.nl");
    devices.set("laptop", {
      cookies: new Map([[SESSION_COOKIE, await createSession(db, user.id, CODER_LOGIN)]]),
      linkSecret: null,
    });
    expect((await coder("laptop").call("/session")).status).toBe(200);
    const sessions = (cookie?: string) =>
      server.request("/api/coder/sessions", {
        headers: { "x-annotinder": "1", ...(cookie ? { cookie: `${SESSION_COOKIE}=${cookie}` } : {}) },
      });
    expect((await sessions()).status).toBe(401);
    const res = await sessions(await createSession(db, user.id, CODER_LOGIN));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([expect.objectContaining({ deployment: DEMO_PUBLIC_ID, ended: null, units: 0 })]);
    // Someone else's login sees none of them
    const other = await ensureUser(db, "other@uni.nl");
    expect(await (await sessions(await createSession(db, other.id, CODER_LOGIN))).json()).toEqual([]);
  });

  it("keeps a logged-in person's own settings (theme, keys) for every device", async () => {
    const user = await ensureUser(db, "keys@uni.nl");
    const cookie = await createSession(db, user.id, CODER_LOGIN);
    const settings = (init: RequestInit = {}, login: string | null = cookie) =>
      server.request("/api/coder/settings", {
        ...init,
        headers: {
          "x-annotinder": "1",
          "content-type": "application/json",
          ...(login ? { cookie: `${SESSION_COOKIE}=${login}` } : {}),
        },
      });
    expect((await settings({}, null)).status).toBe(401);
    expect(await (await settings()).json()).toEqual({});
    const mine = { theme: "dark", answerKeys: true, keyMapping: "letters" };
    expect((await settings({ method: "PUT", body: JSON.stringify(mine) })).status).toBe(200);
    // Another device with the same login
    const device = await createSession(db, user.id, CODER_LOGIN);
    expect(await (await settings({}, device)).json()).toEqual(mine);
    // Only known settings
    expect((await settings({ method: "PUT", body: JSON.stringify({ keyMapping: "qwerty" }) })).status).toBe(400);
    expect((await settings({ method: "PUT", body: JSON.stringify({ other: 1 }) })).status).toBe(400);
  });
});

describe("loading a study", () => {
  const NOTHING = { error: "Nothing here: open the link you were given", code: "link_not_found" };
  const get = (deploymentId: string, path: string, headers: Record<string, string> = {}) =>
    server.request(`/api/d/${deploymentId}${path}`, { headers: { "x-annotinder": "1", ...headers } });

  it("needs a link, device or preview token of the study: other requests read nothing of it", async () => {
    const guesses = [
      get(DEMO_PUBLIC_ID, "/session"),
      get(DEMO_PUBLIC_ID, "/session", { "x-link-secret": "made-up" }),
      get(DEMO_PUBLIC_ID, "/session", { cookie: "annotinder_device=made-up" }),
      get(DEMO_PUBLIC_ID, "/summary", { cookie: "annotinder_device=made-up" }),
      get(DEMO_PUBLIC_ID, "/names", { "x-link-secret": "made-up" }),
      get(DEMO_PUBLIC_ID, "/loop/loop_1/next"),
      server.request(`/api/d/${DEMO_PUBLIC_ID}/continue/redeem`, {
        method: "POST",
        headers: { "x-annotinder": "1", "content-type": "application/json" },
        body: JSON.stringify({ token: "x".repeat(32) }),
      }),
      // A study that doesn't exist answers the same
      get("aaaaaaaaaaaa", "/session", { "x-link-secret": "demo-secret" }),
      get("not-an-id", "/session"),
    ];
    for (const res of await Promise.all(guesses)) {
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual(NOTHING);
    }
    const preview = await get(`${DEMO_PUBLIC_ID}.preview`, "/session", { "x-link-secret": "made-up" });
    expect(preview.status).toBe(401);
    expect(storeCalls).toEqual([]);

    // With the link it loads, and the device comes back without it (also after a restart)
    const c = coder("known");
    expect((await c.call("/session")).status).toBe(200);
    expect(storeCalls).toContain("getDeployment");
    useServer(restart());
    expect((await send("known", "/session")).status).toBe(200);
  });

  it("keeps at most so many studies in memory: the one used longest ago loads again", async () => {
    useServer(restart({ maxDeployments: 1 }));
    const c = coder("few");
    await c.session();
    forgetStoreCalls();
    await c.session();
    expect(storeCalls).not.toContain("getDeployment");
    // The study's preview is a second one
    const { deploymentId, token } = (await (
      await server.request("/api/study/1/deployment/preview", { method: "POST", headers: adminHeaders })
    ).json()) as { deploymentId: string; token: string };
    expect((await get(deploymentId, "/session", { "x-link-secret": token })).status).toBe(200);
    forgetStoreCalls();
    await c.session();
    expect(storeCalls).toContain("getDeployment");
  });
});
