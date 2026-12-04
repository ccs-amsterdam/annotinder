import { and, eq, isNotNull, lte, sql } from "drizzle-orm";
import type { Server } from "../context.js";
import type { Db } from "../db/index.js";
import { identities, sessions } from "../db/schema/index.js";
import { sameIssuer, type Oidc, type ProviderProfile, type RefreshResult } from "../oidc.js";
import { updateProfile } from "./accounts.js";
import { decrypt, deriveKey, encrypt } from "./crypto.js";
import { securityLog } from "./securityLog.js";
import { userForSession, type EndedSession, type SessionUser, type StoredTokens } from "./sessions.js";

// The login provider's tokens kept with a session (the lab's Authentication
// standard, "The session check"; docs/security.md "The session"): the ID
// token, to end the provider's session at logout, and the refresh token of
// the login's offline session (`offline_access`). Both are encrypted with a
// key derived from ANNOTINDER_SECRET; a token that can't be decrypted (the
// secret changed) ends its session.
//
// The session check: while a session is used, the server refreshes its
// token at its provider, at most every OIDC_SESSION_CHECK_INTERVAL. When the
// provider refuses (`invalid_grant`), the session was ended there (the user
// signed out the device, an admin disabled them): ours ends too. When the
// provider can't be reached, the session goes on until the next try, an
// interval later. The new ID token brings the user's current email address
// and name; the session's login (second factor, `auth_time`) stays as it
// was. Concurrent requests share one check. When our session ends, its
// refresh token is revoked (RFC 7009), so the provider's list of sessions
// stays right.

/** Seconds between checks of a session in use (`OIDC_SESSION_CHECK_INTERVAL`). */
export const DEFAULT_SESSION_CHECK = 300;

/** An error's message, with its cause's (openid-client wraps a failed request in "something went wrong"). */
const message = (err: unknown): string =>
  err instanceof Error ? (err.cause ? `${err.message}: ${message(err.cause)}` : err.message) : String(err);

export interface SessionTokensOptions {
  /** `ANNOTINDER_SECRET`: the encryption key is derived from it. */
  secret: string;
  /** The current provider, and the previous one during a move: a session is checked where it logged in. */
  providers: Oidc[];
  /** Seconds between checks of a session in use; null: no session check (`OIDC_SESSION_CHECK=false`). */
  checkEvery: number | null;
  /** `AUTH_INSECURE_DISABLE_EMAIL_VERIFICATION`: an unconfirmed address claims invitations to it. */
  disableEmailVerification: boolean;
}

export class SessionTokens {
  private readonly key: Buffer;
  /** Checks in progress, by session id. */
  private readonly pending = new Map<number, Promise<void>>();
  readonly checkEvery: number | null;

  constructor(
    private readonly db: Db,
    private readonly options: SessionTokensOptions,
  ) {
    this.key = deriveKey(options.secret, "annotinder session tokens");
    this.checkEvery = options.checkEvery;
  }

  /** The provider a session's login came from (whatever the previous one's end date); null: neither. */
  providerOf(issuer: string): Oidc | null {
    return this.options.providers.find((provider) => sameIssuer(provider.issuer, issuer)) ?? null;
  }

  /** A login's tokens, encrypted for the `sessions` table. */
  seal(tokens: { idToken: string | null; refreshToken: string | null }): StoredTokens {
    const sealed = (token: string | null) => (token ? encrypt(this.key, token) : null);
    return { idToken: sealed(tokens.idToken), refreshToken: sealed(tokens.refreshToken) };
  }

  /** A stored token, decrypted; null without one, or when it can't be decrypted. */
  open(stored: string | null): string | null {
    return stored ? decrypt(this.key, stored) : null;
  }

  /** Whether a session in use is due for a check: it has a refresh token, and its last check is an interval ago. */
  due(session: Pick<SessionUser, "checkable" | "checkedAt">): boolean {
    if (this.checkEvery === null || !session.checkable) return false;
    return Date.now() - session.checkedAt.getTime() >= this.checkEvery * 1000;
  }

  /**
   * Checks a session at its provider, if it is due; concurrent calls for one
   * session share one check. `address`: the client address of the request
   * that asks, for the security log.
   */
  check(sessionId: number, address: string | null = null): Promise<void> {
    let pending = this.pending.get(sessionId);
    if (!pending) {
      pending = this.refresh(sessionId, address).finally(() => this.pending.delete(sessionId));
      this.pending.set(sessionId, pending);
    }
    return pending;
  }

  private async refresh(sessionId: number, address: string | null): Promise<void> {
    if (this.checkEvery === null) return;
    // Taking the check records the attempt: a provider that is down is asked again an interval later
    const [session] = await this.db
      .update(sessions)
      .set({ checkedAt: sql`now()` })
      .where(
        and(
          eq(sessions.id, sessionId),
          isNotNull(sessions.refreshToken),
          lte(sessions.checkedAt, sql`now() - make_interval(secs => ${this.checkEvery})`),
        ),
      )
      .returning({ userId: sessions.userId, issuer: sessions.issuer, refreshToken: sessions.refreshToken });
    // Not due (another check took it), or a provider no longer configured: the session ends by its limits
    const provider = session ? this.providerOf(session.issuer) : null;
    if (!session || !provider) return;
    const refreshToken = this.open(session.refreshToken);
    // Encrypted with another ANNOTINDER_SECRET: the user logs in again
    if (!refreshToken) return this.end(sessionId);
    let result: RefreshResult;
    try {
      result = await provider.refresh(refreshToken);
    } catch (err) {
      console.warn("Session check at the login provider failed, the session goes on:", message(err));
      return;
    }
    if ("ended" in result) {
      await this.end(sessionId);
      await securityLog(this.db, session.userId, "session_ended_at_provider", { issuer: session.issuer }, address);
      return;
    }
    const sealed = this.seal(result);
    await this.db
      .update(sessions)
      .set({ refreshToken: sealed.refreshToken, ...(sealed.idToken ? { idToken: sealed.idToken } : {}) })
      .where(eq(sessions.id, sessionId));
    if (result.profile) await this.updateUser(session.userId, result.profile);
  }

  /** The user's email address, its confirmation and name, as the provider says now: only from their own identity. */
  private async updateUser(userId: number, profile: ProviderProfile): Promise<void> {
    const identity = and(
      eq(identities.userId, userId),
      eq(identities.iss, profile.iss),
      eq(identities.sub, profile.sub),
    );
    if ((await this.db.$count(identities, identity)) === 0) {
      console.warn("Session check: the login provider answered for another user; their details stay as they were");
      return;
    }
    const claim = profile.emailVerified || this.options.disableEmailVerification;
    await updateProfile(this.db, userId, profile, { claim });
  }

  private async end(sessionId: number): Promise<void> {
    await this.db.delete(sessions).where(eq(sessions.id, sessionId));
  }

  /**
   * Revokes ended sessions' refresh tokens at their providers. Never fails:
   * a provider that can't be reached is logged. Callers don't wait for it.
   */
  async revoke(ended: (EndedSession | null)[]): Promise<void> {
    await Promise.all(
      ended.map((session) => session && this.revokeToken(session.issuer, this.open(session.refreshToken))),
    );
  }

  /** Revokes a refresh token (not encrypted) at the provider of `issuer`, as `revoke`: a refused login's. */
  async revokeToken(issuer: string, refreshToken: string | null): Promise<void> {
    const provider = this.providerOf(issuer);
    if (!provider || !refreshToken) return;
    await provider.revoke(refreshToken).catch((err: unknown) => {
      console.warn("Revoking a session's token at the login provider failed:", message(err));
    });
  }
}

/**
 * The user of a live session key (`userForSession`), after its session check
 * if one is due: null when the session has ended, here or at the provider.
 * `address`: the request's client address, for the security log.
 */
export async function sessionUser(
  server: Server,
  key: string,
  { active, address = null }: { active: boolean; address?: string | null },
): Promise<SessionUser | null> {
  const user = await userForSession(server.db, key, server.loginLimits, { active });
  const tokens = server.login?.tokens;
  if (!user || !tokens?.due(user)) return user;
  await tokens.check(user.sessionId, address);
  return userForSession(server.db, key, server.loginLimits, { active: false });
}
