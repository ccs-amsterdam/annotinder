import { beforeEach, describe, expect, it } from "vitest";
import type { SessionResponse } from "@annotinder/contracts";
import { ensureUser } from "../shared/accounts.js";
import { createSession } from "../shared/sessions.js";
import { SESSION_COOKIE } from "../researcher/login.js";
import { query } from "./testDb.js";
import {
  CODER_LOGIN,
  addCoders,
  adminHeaders,
  coderId,
  studyLink,
  coder,
  teamSession,
  createSet,
  crowdSession,
  db,
  devices,
  redeploy,
  restart,
  restartWithLogin,
  send,
  sentiment,
  server,
  useServer,
} from "./coderHarness.js";

// Signing in (docs/coder-identity.md §5): a team's coder, whom the
// researchers added, always signs in; a crowd's coder, who came by the
// link, never does, and a login in the browser never names their session.

const LINK = "demo-secret";
type Session = SessionResponse & { code?: string };

/**
 * A device's session on the study's link; `signIn`: sent as "Sign in with
 * another account" (`x-use-login`); `anonymous`: a signed-in person chose
 * to take part anonymously (`x-anonymous-start`).
 */
async function session(device: string, { signIn = false, anonymous = false, params = "" } = {}) {
  const headers: Record<string, string> = { "x-link-secret": LINK };
  if (signIn) headers["x-use-login"] = "1";
  if (anonymous) headers["x-anonymous-start"] = "1";
  if (params) headers["x-url-params"] = params;
  const res = await send(device, "/session", {}, headers);
  return { status: res.status, body: (await res.json()) as Session };
}

/** Logs a device's browser in as this address. */
async function logIn(device: string, email: string) {
  const user = await ensureUser(db, email);
  const cookie = await createSession(db, user.id, CODER_LOGIN);
  if (!devices.has(device)) devices.set(device, { cookies: new Map(), linkSecret: null });
  devices.get(device)!.cookies.set(SESSION_COOKIE, cookie);
}

/** The coder home of a device's login: the studies it lists. */
async function home(device: string) {
  const cookie = [...devices.get(device)!.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  return (await server.request("/api/coder/sessions", { headers: { "x-annotinder": "1", cookie } })).json();
}

const emails = async () =>
  (await query<{ email: string | null }>(db, "SELECT email FROM coder_sessions ORDER BY id")).map((s) => s.email);

/** When anna's email address was confirmed (`coders.email_verified_at`). */
const confirmedAt = async () =>
  (await query<{ at: Date | null }>(db, "SELECT email_verified_at AS at FROM coders WHERE name = 'anna'"))[0]!.at;

/** The researchers change anna's email address. */
const changeEmail = async (email: string | null) =>
  server.request(`/api/study/1/coders/${await coderId("anna")}`, {
    method: "PATCH",
    headers: adminHeaders,
    body: JSON.stringify({ email }),
  });

beforeEach(() => useServer(restartWithLogin()));

describe("coders who join by the link never sign in", () => {
  it("aren't offered to sign in", async () => {
    expect((await session("phone")).body).toMatchObject({ login: null, signIn: "none" });
  });

  it("a signed-in browser gets a session without an email, which another signed-in device doesn't find", async () => {
    await logIn("phone", "c@example.org");
    // Told first that they take part anonymously, also when they ask to follow the login
    expect(await session("phone", { signIn: true })).toMatchObject({ status: 409, body: { code: "anonymous_start" } });
    const phone = await session("phone", { signIn: true, anonymous: true });
    expect(phone.body).toMatchObject({ login: null, signIn: "none", joinedBy: "public" });
    expect(phone.body.session.email).toBeUndefined();
    await logIn("laptop", "c@example.org");
    const laptop = await session("laptop", { signIn: true, anonymous: true });
    expect(laptop.body.sessionId).not.toBe(phone.body.sessionId);
    expect(await emails()).toEqual([null, null]);
    // Nor does the coder home, nor a signed-in device without the link
    expect(await home("laptop")).toEqual([]);
    await logIn("tablet", "c@example.org");
    expect((await send("tablet", "/session")).status).toBe(404);
  });

  it("a session with an email from before isn't read: the login finds it nowhere, the session shows none", async () => {
    const before = await session("phone");
    await query(db, "UPDATE coder_sessions SET email = 'c@example.org'");
    expect((await session("phone")).body).toMatchObject({ sessionId: before.body.sessionId, login: null });
    await logIn("laptop", "c@example.org");
    expect((await session("laptop", { anonymous: true })).body.sessionId).not.toBe(before.body.sessionId);
    expect(await home("laptop")).toEqual([]);
    await logIn("tablet", "c@example.org");
    expect((await send("tablet", "/session")).status).toBe(404);
  });

  it("a coder id that started elsewhere, signed in or not, can only start another session", async () => {
    await redeploy({}, [crowdSession(undefined, { participantParam: { param: "pid" } })]);
    expect((await session("first", { params: "pid=P1" })).status).toBe(200);
    await logIn("second", "c@example.org");
    const elsewhere = await session("second", { params: "pid=P1" });
    // With the study's contact address (none here)
    expect(elsewhere).toEqual({
      status: 409,
      body: { error: expect.any(String), code: "coder_has_session", contact: null },
    });
    const headers = { "x-link-secret": LINK, "x-url-params": "pid=P1", "x-new-session": "1", "x-anonymous-start": "1" };
    const another = (await (await send("second", "/session", {}, headers)).json()) as Session;
    expect(another).toMatchObject({ login: null, signIn: "none" });
    expect(await emails()).toEqual([null, null]);
  });

  it("tell a coder the study's contact person: with a link used on another device, and in the session", async () => {
    // (The development headers' study has no user roles: the contact person is set as such)
    const lab = await ensureUser(db, "lab@uni.example");
    await query(db, `UPDATE studies SET contact_user_id = ${lab.id} WHERE id = 1`);
    await redeploy({}, [crowdSession(undefined, { participantParam: { param: "pid" } })]);
    const contact = { name: null, email: "lab@uni.example" };
    const first = await session("first", { params: "pid=P1" });
    expect(first.body.contact).toEqual(contact);
    expect((await session("second", { params: "pid=P1" })).body).toMatchObject({ code: "coder_has_session", contact });
    // A crowd that doesn't show them
    await query(db, "UPDATE studies SET show_contact = false WHERE id = 1");
    await redeploy({}, [crowdSession(undefined, { participantParam: { param: "pid" } })]);
    expect((await session("first", { params: "pid=P1" })).body.contact).toBeNull();
  });
});

describe("coders the researchers added", () => {
  beforeEach(async () => {
    await addCoders([{ name: "anna", email: "anna@uni.nl" }]);
    await createSet("anna", ["unit-1"], "coder_set");
  });

  it("who must sign in: the session says so, and has nothing more to offer", async () => {
    await redeploy({}, [teamSession()]);
    await logIn("laptop", "anna@uni.nl");
    expect((await session("laptop")).body).toMatchObject({ login: "anna@uni.nl", signIn: "required" });
  });

  it("who must sign in confirm their address the first time; changing it makes it unconfirmed", async () => {
    await redeploy({}, [teamSession()]);
    expect(await confirmedAt()).toBeNull();
    await logIn("laptop", "Anna@uni.nl");
    await session("laptop");
    const first = await confirmedAt();
    expect(first).not.toBeNull();
    // Signing in again on another device keeps the first time
    await logIn("phone", "anna@uni.nl");
    await session("phone");
    expect(await confirmedAt()).toEqual(first);
    // The same address (in other case) stays confirmed; another one isn't, until the coder signs in with it
    expect((await changeEmail("ANNA@uni.nl")).status).toBe(200);
    expect(await confirmedAt()).toEqual(first);
    await changeEmail("anna@other.nl");
    expect(await confirmedAt()).toBeNull();
    await logIn("tablet", "anna@other.nl");
    await session("tablet");
    expect(await confirmedAt()).not.toBeNull();
  });

  it("don't sign in with a login whose address the provider doesn't confirm", async () => {
    await redeploy({}, [teamSession()]);
    await logIn("laptop", "anna@uni.nl");
    await query(db, "UPDATE users SET email_verified = false");
    expect(await session("laptop")).toMatchObject({ status: 401, body: { code: "auth_required" } });
    expect(await confirmedAt()).toBeNull();
    expect(await emails()).toEqual([]);
  });

  it("on a server without a login: the link doesn't start", async () => {
    await redeploy({}, [teamSession()]);
    useServer(restart());
    const res = await send("laptop", "/session", {}, { "x-link-secret": await studyLink() });
    expect(await res.json()).toMatchObject({ code: "auth_required" });
  });
});

describe("a coder whose login ends while coding", () => {
  beforeEach(async () => {
    await addCoders([{ name: "anna", email: "anna@uni.nl" }]);
    await createSet("anna", ["unit-1"], "coder_set");
  });

  it("goes on coding on the device: its session is linked to the email, and no longer needs the login", async () => {
    await redeploy({}, [teamSession()]);
    await logIn("laptop", "anna@uni.nl");
    const laptop = coder("laptop", LINK);
    const started = await laptop.session();
    expect(started.login).toBe("anna@uni.nl");
    // Past AUTH_SESSION_IDLE and AUTH_SESSION_MAX
    await query(
      db,
      "UPDATE sessions SET last_active_at = now() - interval '2 days', created = now() - interval '2 days'",
    );
    expect(await laptop.session()).toMatchObject({ sessionId: started.sessionId, login: "anna@uni.nl" });
    const unit = await laptop.next();
    expect((await laptop.submit(unit!.id, sentiment("positive"))).status).toBe(200);
  });
});
