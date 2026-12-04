import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../db/index.js";
import { createServer, type AppOptions } from "../app.js";
import { decrypt, deriveKey } from "../shared/crypto.js";
import { DEFAULT_LOGIN_LIMITS, sweepExpiredSessions } from "../shared/sessions.js";
import { emptyDb, query } from "./testDb.js";
import { CLIENT_ID, CLIENT_SECRET, ISSUER, mockIssuer } from "./mockIssuer.js";

// The session check with the login provider (shared/sessionTokens.ts),
// against a mock provider: the refresh token kept with the session,
// encrypted; refreshed while the session is used, at most every interval;
// the session ending when the provider refuses; and revocation when it ends.

const PUBLIC_URL = "http://annotinder.test";
const SECRET = "test-secret";
const OLD = "https://old-idp.test";

let db: Db;
let issuer: ReturnType<typeof mockIssuer>;
let old: ReturnType<typeof mockIssuer>;
let server: ReturnType<typeof createServer>;

const provider = (idp: ReturnType<typeof mockIssuer>, url = ISSUER) => ({
  issuer: url,
  clientId: CLIENT_ID,
  clientSecret: CLIENT_SECRET,
  fetch: idp.fetch,
});

function newServer({ secret = SECRET, sessionCheck }: { secret?: string; sessionCheck?: number | false } = {}) {
  const options: AppOptions = {
    secret,
    admins: ["jane@uni.nl"],
    login: {
      oidc: provider(issuer),
      publicUrl: PUBLIC_URL,
      accountUrl: `${ISSUER}/account`,
      previous: { oidc: provider(old, OLD), until: new Date(Date.now() + 86_400_000) },
      ...(sessionCheck !== undefined ? { sessionCheck } : {}),
    },
  };
  return createServer(db, options);
}

beforeEach(async () => {
  db = await emptyDb();
  issuer = mockIssuer();
  old = mockIssuer(OLD);
  server = newServer();
});

const jane = { email: "jane@uni.nl", email_verified: true, name: "Jane", amr: ["pwd", "mfa"] };

/** Logs in (at the previous provider with `previous`); returns the session cookie and where the browser went first. */
async function logIn(claims: Record<string, unknown> = jane, { previous = false } = {}) {
  const start = await server.app.request(`/api/auth/login?returnTo=/${previous ? "&provider=previous" : ""}`);
  const cookie = start.headers.getSetCookie()[0]!.split(";")[0]!;
  const { code, state } = (previous ? old : issuer).approve(start.headers.get("location")!, claims);
  const done = await server.app.request(`/api/auth/callback?code=${code}&state=${state}`, { headers: { cookie } });
  const session = done.headers
    .getSetCookie()
    .map((set) => set.split(";")[0]!)
    .find((pair) => pair.startsWith("annotinder_session="))!;
  return { session, authorizeUrl: new URL(start.headers.get("location")!) };
}

/** A researcher API request with this session cookie. */
const api = (session: string, path: string, init: RequestInit = {}) =>
  server.app.request(path, {
    ...init,
    headers: { cookie: session, "x-annotinder": "1", "content-type": "application/json", ...init.headers },
  });

const me = async (session: string) => (await api(session, "/api/me")).json() as Promise<Record<string, unknown>>;
const stored = async () =>
  (await query<{ refresh_token: string | null; id_token: string | null }>(db, "SELECT * FROM sessions"))[0];
const open = (value: string | null | undefined) => decrypt(deriveKey(SECRET, "annotinder session tokens"), value ?? "");
/** The last check of every session was this many minutes ago. */
const checkedAgo = (minutes: number) =>
  query(db, "UPDATE sessions SET checked_at = now() - make_interval(mins => $1)", [minutes]);
const sessionCount = async () => (await query<{ n: number }>(db, "SELECT count(*)::int AS n FROM sessions"))[0]!.n;

describe("the session check", () => {
  it("asks for offline_access, and keeps the refresh token with the session, encrypted", async () => {
    const { session, authorizeUrl } = await logIn();
    expect(authorizeUrl.searchParams.get("scope")).toBe("openid email profile offline_access");
    const row = await stored();
    expect(row!.refresh_token).toMatch(/^v1\./);
    expect(issuer.refreshTokens()).toEqual([open(row!.refresh_token)]);
    expect(await (await api(session, "/api/me")).text()).not.toContain(open(row!.refresh_token)!);
  });

  it("refreshes at most every interval while the session is used, and keeps the new token", async () => {
    const { session } = await logIn();
    expect((await api(session, "/api/me")).status).toBe(200);
    expect(issuer.state.refreshes).toBe(0);
    await checkedAgo(4);
    await api(session, "/api/me");
    expect(issuer.state.refreshes).toBe(0);
    await checkedAgo(5);
    expect((await api(session, "/api/me")).status).toBe(200);
    expect(issuer.state.refreshes).toBe(1);
    // The provider rotated the token: the server keeps the new one
    expect(issuer.refreshTokens()).toEqual([open((await stored())!.refresh_token)]);
    await api(session, "/api/me");
    expect(issuer.state.refreshes).toBe(1);
  });

  it("takes the email address, its confirmation and the name from the provider, not the login's second factor", async () => {
    const { session } = await logIn();
    expect(await me(session)).toMatchObject({ email: "jane@uni.nl", name: "Jane", accountUrl: `${ISSUER}/account` });
    const [before] = await query<{ auth_time: Date; mfa: boolean }>(db, "SELECT auth_time, mfa FROM sessions");
    issuer.updateProfile("user-1", { email: "Jane@New.org", name: "Jane Doe" });
    await checkedAgo(10);
    // Refreshed ID tokens may lack the second factor (amr): the session's login stays as it was
    expect(await me(session)).toMatchObject({
      email: "jane@new.org",
      name: "Jane Doe",
      role: "admin",
      twoFactor: { used: true },
    });
    expect(await query(db, "SELECT auth_time, mfa FROM sessions")).toEqual([before]);
    // An address the provider no longer confirms: recorded; the next login is refused, this session goes on
    issuer.updateProfile("user-1", { email_verified: false });
    await checkedAgo(10);
    await me(session);
    expect(await query(db, "SELECT email, email_verified FROM users")).toEqual([
      { email: "jane@new.org", email_verified: false },
    ]);
  });

  it("keeps the stored address when the provider sends a new one it didn't confirm", async () => {
    const { session } = await logIn();
    await query(db, "INSERT INTO users (email) VALUES ('mallory@uni.nl')");
    await query(
      db,
      "INSERT INTO roles (role, user_id) SELECT 'researcher', id FROM users WHERE email = 'mallory@uni.nl'",
    );
    issuer.updateProfile("user-1", { email: "mallory@uni.nl", name: "Jane Doe", email_verified: false });
    await checkedAgo(10);
    expect(await me(session)).toMatchObject({ email: "jane@uni.nl", name: "Jane Doe" });
    expect(await query(db, "SELECT email, email_verified FROM users ORDER BY id")).toEqual([
      { email: "jane@uni.nl", email_verified: true },
      { email: "mallory@uni.nl", email_verified: null },
    ]);
    // The invitation to the unconfirmed address stays unclaimed
    expect(
      await query(db, "SELECT u.email FROM users u JOIN roles r ON r.user_id = u.id WHERE r.role = 'researcher'"),
    ).toEqual([{ email: "mallory@uni.nl" }]);
  });

  it("a new address claims its invitations, as at a login", async () => {
    const { session } = await logIn({ ...jane, email: "ann@uni.nl" });
    await query(db, "INSERT INTO users (email) VALUES ('ann@new.org')");
    await query(db, "INSERT INTO roles (role, user_id) SELECT 'researcher', id FROM users WHERE email = 'ann@new.org'");
    issuer.updateProfile("user-1", { email: "ann@new.org" });
    await checkedAgo(10);
    await me(session);
    expect(await query(db, "SELECT u.email, r.role FROM users u JOIN roles r ON r.user_id = u.id")).toEqual([
      { email: "ann@new.org", role: "researcher" },
    ]);
  });

  it("ends the session when the provider refuses (invalid_grant): it was ended there", async () => {
    const { session } = await logIn();
    issuer.endSessions("user-1");
    await checkedAgo(10);
    expect((await api(session, "/api/me")).status).toBe(401);
    expect(await sessionCount()).toBe(0);
    expect(await query(db, "SELECT event FROM security_log ORDER BY id DESC LIMIT 1")).toEqual([
      { event: "session_ended_at_provider" },
    ]);
  });

  it("keeps the session when the provider can't be reached, and tries again an interval later", async () => {
    const { session } = await logIn();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    issuer.state.down = true;
    await checkedAgo(10);
    expect((await api(session, "/api/me")).status).toBe(200);
    expect((await api(session, "/api/me")).status).toBe(200);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toBe("Session check at the login provider failed, the session goes on:");
    warn.mockRestore();
    issuer.state.down = false;
    await api(session, "/api/me");
    expect(issuer.state.refreshes).toBe(0);
    await checkedAgo(10);
    await api(session, "/api/me");
    expect(issuer.state.refreshes).toBe(1);
  });

  it("concurrent requests share one check", async () => {
    const { session } = await logIn();
    await checkedAgo(10);
    const sessionId = (await query<{ id: number }>(db, "SELECT id FROM sessions"))[0]!.id;
    const tokens = server.server.login!.tokens;
    const checks = [tokens.check(sessionId), tokens.check(sessionId)];
    expect(checks[0]).toBe(checks[1]);
    await Promise.all(checks);
    await checkedAgo(10);
    const answers = await Promise.all([1, 2, 3, 4].map(() => api(session, "/api/me")));
    expect(answers.map((res) => res.status)).toEqual([200, 200, 200, 200]);
    expect(issuer.state.refreshes).toBe(2);
  });

  it("ends a session whose token can't be decrypted (ANNOTINDER_SECRET changed)", async () => {
    const { session } = await logIn();
    server = newServer({ secret: "another-secret" });
    expect((await api(session, "/api/me")).status).toBe(200);
    await checkedAgo(10);
    expect((await api(session, "/api/me")).status).toBe(401);
    expect(await sessionCount()).toBe(0);
  });

  it("checks a session at the provider it logged in with", async () => {
    const { session } = await logIn({ ...jane, sub: "old-jane" }, { previous: true });
    await checkedAgo(10);
    expect((await api(session, "/api/me")).status).toBe(200);
    expect([old.state.refreshes, issuer.state.refreshes]).toEqual([1, 0]);
  });

  it("OIDC_SESSION_CHECK=false: no offline_access, no checks, and a hardening warning", async () => {
    server = newServer({ sessionCheck: false });
    const { session, authorizeUrl } = await logIn();
    expect(authorizeUrl.searchParams.get("scope")).toBe("openid email profile");
    expect((await stored())!.refresh_token).toBeNull();
    issuer.endSessions("user-1");
    await checkedAgo(10);
    expect((await api(session, "/api/me")).status).toBe(200);
    expect(issuer.state.refreshes).toBe(0);
    const warnings = (await (await api(session, "/api/admin/warnings")).json()) as { code: string }[];
    expect(warnings.map((warning) => warning.code)).toContain("no_session_check");
    server = newServer();
    const checked = (await (await api(session, "/api/admin/warnings")).json()) as { code: string }[];
    expect(checked.map((warning) => warning.code)).not.toContain("no_session_check");
  });
});

describe("revoking the refresh token when the session ends", () => {
  it("at logout, which still ends the provider's session (RP-Initiated Logout)", async () => {
    const { session } = await logIn();
    const row = await stored();
    const res = await api(session, "/api/auth/logout", { method: "POST" });
    const { redirect } = (await res.json()) as { redirect: string };
    expect(new URL(redirect).searchParams.get("id_token_hint")).toBe(open(row!.id_token));
    await vi.waitFor(() => expect(issuer.state.revoked).toEqual([open(row!.refresh_token)]));
    expect(issuer.refreshTokens()).toEqual([]);
  });

  it("when a new login replaces the session", async () => {
    const { session } = await logIn();
    const first = open((await stored())!.refresh_token);
    const start = await server.app.request("/api/auth/login?returnTo=/");
    const { code, state } = issuer.approve(start.headers.get("location")!, jane);
    const cookie = `${start.headers.getSetCookie()[0]!.split(";")[0]!}; ${session}`;
    await server.app.request(`/api/auth/callback?code=${code}&state=${state}`, { headers: { cookie } });
    await vi.waitFor(() => expect(issuer.state.revoked).toEqual([first]));
    expect(issuer.refreshTokens()).toEqual([open((await stored())!.refresh_token)]);
  });

  it("when a login is refused (an unconfirmed address): no session, no offline session", async () => {
    await logIn({ ...jane, email_verified: false });
    expect(await sessionCount()).toBe(0);
    await vi.waitFor(() => expect(issuer.state.revoked.length).toBe(1));
    expect(issuer.refreshTokens()).toEqual([]);
  });

  it("when expired sessions are swept", async () => {
    await logIn();
    const token = open((await stored())!.refresh_token);
    await query(db, "UPDATE sessions SET created = now() - interval '2 days'");
    const tokens = server.server.login!.tokens;
    const stop = sweepExpiredSessions(db, DEFAULT_LOGIN_LIMITS, (ended) => void tokens.revoke(ended), 10);
    await vi.waitFor(() => expect(issuer.state.revoked).toEqual([token]));
    stop();
    expect(await sessionCount()).toBe(0);
  });

  it("when the account is deleted", async () => {
    const { session } = await logIn({ ...jane, email: "ann@uni.nl" });
    const token = open((await stored())!.refresh_token);
    const res = await api(session, "/api/me", { method: "DELETE", body: JSON.stringify({ confirm: "ann@uni.nl" }) });
    expect(res.status).toBe(204);
    await vi.waitFor(() => expect(issuer.state.revoked).toEqual([token]));
  });

  it("never in the way: a provider that can't be reached is logged", async () => {
    const { session } = await logIn();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    issuer.state.down = true;
    expect((await api(session, "/api/auth/logout", { method: "POST" })).status).toBe(200);
    await vi.waitFor(() =>
      expect(warn).toHaveBeenCalledWith(
        "Revoking a session's token at the login provider failed:",
        expect.stringContaining("provider down"),
      ),
    );
    warn.mockRestore();
    expect(await sessionCount()).toBe(0);
  });
});
