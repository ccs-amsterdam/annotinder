import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginSessionSchema } from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { createServer } from "../app.js";
import { createApiKey } from "../shared/accounts.js";
import { decrypt, deriveKey } from "../shared/crypto.js";
import { deviceDescription } from "../shared/devices.js";
import { emptyDb, query } from "./testDb.js";
import { CLIENT_ID, CLIENT_SECRET, ISSUER, mockIssuer } from "./mockIssuer.js";

// The user's own login sessions (`/me/sessions`, researcher/me.ts): the
// browser of each, recorded coarsely at login; ending one, or all the others,
// which revokes their logins at the provider; never someone else's, never
// with an API key.

const SECRET = "test-secret";
const FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";

describe("the browser of a login session", () => {
  it("is the browser and operating system, without versions", () => {
    expect(deviceDescription(FIREFOX)).toBe("Firefox on Linux");
    expect(deviceDescription(IPHONE)).toBe("Safari on iPhone");
    expect(
      deviceDescription(
        "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
      ),
    ).toBe("Safari on iPad");
    expect(
      deviceDescription(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0",
      ),
    ).toBe("Edge on Windows");
    expect(
      deviceDescription(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      ),
    ).toBe("Chrome on macOS");
    expect(deviceDescription("curl/8.5.0 (Linux)")).toBe("A browser on Linux");
    expect(deviceDescription("curl/8.5.0")).toBeNull();
    expect(deviceDescription(undefined)).toBeNull();
  });
});

let db: Db;
let issuer: ReturnType<typeof mockIssuer>;
let server: ReturnType<typeof createServer>;

beforeEach(async () => {
  db = await emptyDb();
  issuer = mockIssuer();
  server = createServer(db, {
    secret: SECRET,
    login: {
      oidc: { issuer: ISSUER, clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, fetch: issuer.fetch },
      publicUrl: "http://annotinder.test",
    },
  });
});

const jane = { email: "jane@uni.nl", email_verified: true, amr: ["pwd", "mfa"] };

/** Logs in from a browser; returns the session cookie. */
async function logIn(userAgent: string, claims: Record<string, unknown> = jane): Promise<string> {
  const headers = { "user-agent": userAgent };
  const start = await server.app.request("/api/auth/login?returnTo=/", { headers });
  const cookie = start.headers.getSetCookie()[0]!.split(";")[0]!;
  const { code, state } = issuer.approve(start.headers.get("location")!, claims);
  const done = await server.app.request(`/api/auth/callback?code=${code}&state=${state}`, {
    headers: { ...headers, cookie },
  });
  return done.headers
    .getSetCookie()
    .map((set) => set.split(";")[0]!)
    .find((pair) => pair.startsWith("annotinder_session="))!;
}

/** A researcher API request with this session cookie, or API key (`Bearer ...`). */
const api = (who: string, path: string, init: RequestInit = {}) =>
  server.app.request(`/api${path}`, {
    ...init,
    headers: who.startsWith("Bearer ")
      ? { authorization: who }
      : { cookie: who, "x-annotinder": "1", "content-type": "application/json" },
  });

const list = async (session: string) =>
  LoginSessionSchema.array().parse(await (await api(session, "/me/sessions")).json());
const open = (value: string | null) => decrypt(deriveKey(SECRET, "annotinder session tokens"), value ?? "");
const refreshTokens = async () =>
  (await query<{ refresh_token: string | null }>(db, "SELECT refresh_token FROM sessions ORDER BY id")).map((row) =>
    open(row.refresh_token),
  );
const events = () =>
  query<{ event: string; details: unknown }>(
    db,
    "SELECT event, details FROM security_log WHERE event LIKE 'session_%'",
  );

describe("the user's login sessions", () => {
  it("lists only the user's own live sessions, with their browser, and which one is this", async () => {
    const laptop = await logIn(FIREFOX);
    await logIn(IPHONE);
    await logIn(FIREFOX, { ...jane, email: "ann@uni.nl", sub: "user-2" });
    const sessions = await list(laptop);
    expect(sessions.map((s) => [s.device, s.current, s.mfa])).toEqual(
      expect.arrayContaining([
        ["Firefox on Linux", true, true],
        ["Safari on iPhone", false, true],
      ]),
    );
    expect(sessions).toHaveLength(2);
    // An ended one (past AUTH_SESSION_MAX) isn't listed
    await query(db, "UPDATE sessions SET created = now() - interval '2 days' WHERE device = 'Safari on iPhone'");
    expect(await list(laptop)).toHaveLength(1);
  });

  it("ends another session, and revokes its login at the provider", async () => {
    const laptop = await logIn(FIREFOX);
    const phone = await logIn(IPHONE);
    const [, phoneToken] = await refreshTokens();
    const other = (await list(laptop)).find((s) => !s.current)!;
    expect((await api(laptop, `/me/sessions/${other.id}`, { method: "DELETE" })).status).toBe(204);
    expect((await api(phone, "/me")).status).toBe(401);
    await vi.waitFor(() => expect(issuer.state.revoked).toEqual([phoneToken]));
    expect(await events()).toEqual([{ event: "session_ended_by_user", details: { sessionId: other.id } }]);
  });

  it("doesn't end this session (log out instead), nor someone else's", async () => {
    const laptop = await logIn(FIREFOX);
    const ann = await logIn(FIREFOX, { ...jane, email: "ann@uni.nl", sub: "user-2" });
    const [mine] = await list(laptop);
    const [hers] = await list(ann);
    const current = await api(laptop, `/me/sessions/${mine!.id}`, { method: "DELETE" });
    expect(current.status).toBe(409);
    expect(await current.json()).toMatchObject({ code: "current_session" });
    expect((await api(laptop, `/me/sessions/${hers!.id}`, { method: "DELETE" })).status).toBe(404);
    expect((await api(ann, "/me")).status).toBe(200);
    expect(issuer.state.revoked).toEqual([]);
  });

  it("ends all the other sessions, keeping this one", async () => {
    const laptop = await logIn(FIREFOX);
    await logIn(IPHONE);
    await logIn(IPHONE);
    const ann = await logIn(FIREFOX, { ...jane, email: "ann@uni.nl", sub: "user-2" });
    const res = await api(laptop, "/me/sessions/end-others", { method: "POST" });
    expect(await res.json()).toEqual({ ended: 2 });
    expect((await list(laptop)).map((s) => s.current)).toEqual([true]);
    expect((await api(ann, "/me")).status).toBe(200);
    await vi.waitFor(() => expect(issuer.state.revoked).toHaveLength(2));
    expect(await events()).toEqual([{ event: "session_ended_by_user", details: { others: 2 } }]);
  });

  it("are not for API keys", async () => {
    const laptop = await logIn(FIREFOX);
    const [user] = await query<{ id: number }>(db, "SELECT id FROM users");
    const key = `Bearer ${(await createApiKey(db, user!.id, { label: "script" })).key}`;
    const [session] = await list(laptop);
    for (const res of [
      await api(key, "/me/sessions"),
      await api(key, `/me/sessions/${session!.id}`, { method: "DELETE" }),
      await api(key, "/me/sessions/end-others", { method: "POST" }),
    ]) {
      expect(res.status).toBe(403);
      expect(await res.json()).toMatchObject({ code: "not_with_api_key" });
    }
    expect((await api(laptop, "/me")).status).toBe(200);
  });
});
