import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { Hono } from "hono";

// A minimal OpenID Connect provider for tests, reached through `fetch`
// (no sockets): discovery, JWKS, a token endpoint and a revocation endpoint;
// discovery also names an `end_session_endpoint` unless `endSession` is
// false. The authorization step is the test's: it reads the login redirect
// and calls `approve` with the claims the "user" logs in with, getting the
// code the provider would send back. A login with `offline_access` gets a
// refresh token: refreshing it rotates it, and is refused (`invalid_grant`)
// once its session was ended (`endSessions`) or it was revoked. `down`: the
// provider can't be reached.

export const ISSUER = "https://idp.test";
const DEFAULT_ISSUER = ISSUER;
export const CLIENT_ID = "annotinder";
export const CLIENT_SECRET = "s3cret";

interface Grant {
  claims: Record<string, unknown>;
  nonce: string;
  challenge: string;
  redirectUri: string;
  offline: boolean;
}

/** An offline session: the claims of the login, and what the user's profile says now (`updateProfile`). */
interface OfflineSession {
  claims: Record<string, unknown>;
}

export function mockIssuer(ISSUER = DEFAULT_ISSUER, { endSession = true }: { endSession?: boolean } = {}) {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "ES256", use: "sig" };
  const grants = new Map<string, Grant>();
  /** Offline sessions, by their current refresh token. */
  const offline = new Map<string, OfflineSession>();
  /** Profile changes since the login, by `sub`. */
  const profiles = new Map<string, Record<string, unknown>>();
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const state = { down: false, refreshes: 0, revoked: [] as string[] };

  const idToken = (claims: Record<string, unknown>) => {
    const input = `${b64({ alg: "ES256", kid: "k1", typ: "JWT" })}.${b64(claims)}`;
    return `${input}.${sign("sha256", Buffer.from(input), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
  };
  const clientAuthenticated = (form: Record<string, unknown>) =>
    form.client_id === CLIENT_ID && form.client_secret === CLIENT_SECRET;
  const subOf = (claims: Record<string, unknown>) => String(claims.sub ?? "user-1");
  /** A new refresh token for an offline session. */
  const issueRefreshToken = (session: OfflineSession) => {
    const token = randomBytes(16).toString("hex");
    offline.set(token, session);
    return token;
  };

  const app = new Hono();
  app.get("/.well-known/openid-configuration", (c) =>
    c.json({
      issuer: ISSUER,
      authorization_endpoint: `${ISSUER}/authorize`,
      token_endpoint: `${ISSUER}/token`,
      jwks_uri: `${ISSUER}/jwks`,
      revocation_endpoint: `${ISSUER}/revoke`,
      ...(endSession ? { end_session_endpoint: `${ISSUER}/logout` } : {}),
      response_types_supported: ["code"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["ES256"],
      code_challenge_methods_supported: ["S256"],
    }),
  );
  app.get("/jwks", (c) => c.json({ keys: [jwk] }));
  app.post("/token", async (c) => {
    const form = await c.req.parseBody();
    if (!clientAuthenticated(form)) return c.json({ error: "invalid_client" }, 401);
    const now = Math.floor(Date.now() / 1000);
    const token = (claims: Record<string, unknown>) => ({
      iss: ISSUER,
      aud: CLIENT_ID,
      iat: now,
      exp: now + 300,
      ...claims,
    });
    if (form.grant_type === "refresh_token") {
      state.refreshes++;
      const session = offline.get(String(form.refresh_token));
      offline.delete(String(form.refresh_token));
      if (!session) return c.json({ error: "invalid_grant", error_description: "Offline session not active" }, 400);
      // Like Keycloak's: the login's auth_time, no amr; the profile as it is now
      const current: Record<string, unknown> = { ...session.claims, ...profiles.get(subOf(session.claims)) };
      delete current.amr;
      delete current.nonce;
      return c.json({
        access_token: "at",
        token_type: "Bearer",
        expires_in: 300,
        refresh_token: issueRefreshToken(session),
        id_token: idToken(token(current)),
      });
    }
    const grant = grants.get(String(form.code));
    grants.delete(String(form.code));
    const verifier = String(form.code_verifier ?? "");
    if (
      !grant ||
      form.redirect_uri !== grant.redirectUri ||
      createHash("sha256").update(verifier).digest("base64url") !== grant.challenge
    ) {
      return c.json({ error: "invalid_grant" }, 400);
    }
    const claims = { sub: "user-1", auth_time: now, nonce: grant.nonce, ...grant.claims };
    return c.json({
      access_token: "at",
      token_type: "Bearer",
      expires_in: 300,
      ...(grant.offline ? { refresh_token: issueRefreshToken({ claims }) } : {}),
      id_token: idToken(token(claims)),
    });
  });
  // RFC 7009: the token's session ends; unknown tokens are fine too
  app.post("/revoke", async (c) => {
    const form = await c.req.parseBody();
    if (!clientAuthenticated(form)) return c.json({ error: "invalid_client" }, 401);
    state.revoked.push(String(form.token));
    offline.delete(String(form.token));
    return c.body(null, 200);
  });

  return {
    fetch: ((input: string | URL | Request, init?: RequestInit) => {
      if (state.down) return Promise.reject(new Error("provider down"));
      const url = new URL(input instanceof Request ? input.url : String(input));
      return app.request(url.pathname + url.search, input instanceof Request ? input : init);
    }) as typeof fetch,
    /** The user logs in at `authorizeUrl` (the server's redirect) with these claims; returns the code. */
    approve(authorizeUrl: string, claims: Record<string, unknown>): { code: string; state: string } {
      const url = new URL(authorizeUrl);
      const code = randomBytes(16).toString("hex");
      grants.set(code, {
        claims,
        nonce: url.searchParams.get("nonce")!,
        challenge: url.searchParams.get("code_challenge")!,
        redirectUri: url.searchParams.get("redirect_uri")!,
        offline: (url.searchParams.get("scope") ?? "").split(" ").includes("offline_access"),
      });
      return { code, state: url.searchParams.get("state")! };
    },
    /** The user changes their profile at the provider (e.g. their email address): the next refresh says so. */
    updateProfile(sub: string, claims: Record<string, unknown>): void {
      profiles.set(sub, { ...profiles.get(sub), ...claims });
    },
    /** Ends a user's offline sessions (an admin disables them, they sign out a device): refreshing is refused. */
    endSessions(sub: string): void {
      for (const [token, session] of offline) if (subOf(session.claims) === sub) offline.delete(token);
    },
    /** The refresh tokens that are valid now. */
    refreshTokens: () => [...offline.keys()],
    /** Whether the provider can be reached, the refreshes asked for, and the tokens revoked. */
    state,
  };
}
