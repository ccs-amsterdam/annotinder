import { and, desc, eq, gt, isNull, ne, not, sql } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { sessions, users } from "../db/schema/index.js";
import { accountRole } from "../db/sql.js";
import type { User } from "./accounts.js";
import { randomToken, sha256Hex } from "./crypto.js";
import { deleteUnusedOAuthClients } from "./oauthClients.js";

// Login sessions (the `sessions` table): a random key in an httpOnly
// cookie, its hash in the database (docs/security.md "The session"). A
// session ends after `sessionIdle` seconds without activity, and
// `sessionMax` seconds after the login. Activity is a request that changes
// something, or the client reporting that the user types or clicks
// (`POST /api/auth/activity`): background requests (the client refreshing
// a page) don't keep a session. The time of the last activity is written
// at most once a minute. A session remembers whether its login used a
// second factor (`mfa`), when the provider authenticated the user
// (`authTime`), the last step-up with the PIN (`pinAt`) and the last
// sensitive action (`stepUpAt`): step-up, researcher/auth.ts. It keeps the provider's tokens, encrypted, for the
// session check and to end the provider's sessions with ours
// (shared/sessionTokens.ts): functions that end sessions return them. The
// user sees their live sessions, with the browser of each (`device`), and
// ends them (`GET /me/sessions`, researcher/me.ts).

/** How long logins and step-ups last, in seconds (config.ts has the settings). */
export interface LoginLimits {
  /** Without activity, before the user logs in again (`AUTH_SESSION_IDLE`). */
  sessionIdle: number;
  /** In total, before the user logs in again (`AUTH_SESSION_MAX`). */
  sessionMax: number;
  /** How old the login (or the last PIN) may be for sensitive actions (`AUTH_STEP_UP_MAX_AGE`). */
  stepUpMaxAge: number;
  /** How long after that login or PIN, or the last sensitive action, the next one may come (`AUTH_STEP_UP_IDLE`). */
  stepUpIdle: number;
}

export const DEFAULT_LOGIN_LIMITS: LoginLimits = {
  sessionIdle: 30 * 60,
  sessionMax: 24 * 60 * 60,
  stepUpMaxAge: 60 * 60,
  stepUpIdle: 15 * 60,
};

/** Activity is written again once the last write is this old. */
const ACTIVITY_WRITE_EVERY = sql`interval '1 minute'`;

/** Requests that only read (GET, HEAD) aren't activity: the client refreshes pages in the background. */
export const isActivity = (method: string) => method !== "GET" && method !== "HEAD";

export interface SessionLogin {
  /** The login used a second factor (`OIDC_MFA_CLAIM`). */
  mfa: boolean;
  /** When the provider authenticated the user (`auth_time`); null if it didn't say. */
  authTime: Date | null;
  /** The provider's issuer. */
  issuer: string;
}

/** The provider's tokens kept with a session, encrypted (`SessionTokens.seal`); null: none. */
export interface StoredTokens {
  idToken: string | null;
  refreshToken: string | null;
}

/** An ended session: its provider and tokens, to end the provider's sessions as well. */
export type EndedSession = StoredTokens & { issuer: string };

/** What `EndedSession` reads from a deleted row. */
export const endedSession = { issuer: sessions.issuer, idToken: sessions.idToken, refreshToken: sessions.refreshToken };

/**
 * A new session for a user; returns the key for the cookie. `device`: the
 * browser, coarsely ("Firefox on Linux", shared/devices.ts); `address`:
 * the client address (shared/clientAddress.ts).
 */
export async function createSession(
  db: Db,
  userId: number,
  login: SessionLogin & { device?: string | null; address?: string | null },
  tokens: StoredTokens = { idToken: null, refreshToken: null },
): Promise<string> {
  const key = randomToken();
  await db.insert(sessions).values({
    userId,
    keyHash: sha256Hex(key),
    mfa: login.mfa,
    authTime: login.authTime,
    issuer: login.issuer,
    device: login.device ?? null,
    address: login.address ?? null,
    ...tokens,
  });
  return key;
}

/** The sessions that haven't ended. */
const live = ({ sessionIdle, sessionMax }: LoginLimits) =>
  and(
    gt(sessions.lastActiveAt, sql`now() - make_interval(secs => ${sessionIdle})`),
    gt(sessions.created, sql`now() - make_interval(secs => ${sessionMax})`),
  );

/**
 * A live session's user, whether the provider confirmed their address, its
 * login, its last PIN and sensitive action, and its last session check
 * (`checkable`: it has a refresh token).
 */
export type SessionUser = User &
  SessionLogin & {
    emailVerified: boolean;
    sessionId: number;
    pinAt: Date | null;
    stepUpAt: Date | null;
    checkedAt: Date;
    checkable: boolean;
  };

/**
 * The user of a live session key (not blocked), with the session's login
 * and last sensitive action. `active`: the request is the user's activity,
 * which keeps the session. The session check is the caller's
 * (`sessionUser`, shared/sessionTokens.ts).
 */
export async function userForSession(
  db: Db,
  key: string,
  limits: LoginLimits,
  { active }: { active: boolean },
): Promise<SessionUser | null> {
  const [row] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: accountRole(users.id),
      emailVerified: sql<boolean>`${users.emailVerified} IS TRUE`,
      sessionId: sessions.id,
      mfa: sessions.mfa,
      authTime: sessions.authTime,
      pinAt: sessions.pinAt,
      stepUpAt: sessions.stepUpAt,
      issuer: sessions.issuer,
      checkedAt: sessions.checkedAt,
      checkable: sql<boolean>`${sessions.refreshToken} IS NOT NULL`,
      written: sql<boolean>`${sessions.lastActiveAt} > now() - ${ACTIVITY_WRITE_EVERY}`,
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.keyHash, sha256Hex(key)), live(limits), isNull(users.blockedAt)));
  if (!row) return null;
  const { written, ...user } = row;
  if (active && !written)
    await db
      .update(sessions)
      .set({ lastActiveAt: sql`now()` })
      .where(eq(sessions.id, row.sessionId));
  return user;
}

/** A sensitive action now: the step-up's idle time starts again (researcher/auth.ts). */
export async function recordStepUp(db: Db, sessionId: number): Promise<void> {
  await db.update(sessions).set({ stepUpAt: new Date() }).where(eq(sessions.id, sessionId));
}

/** A step-up with the PIN at `at`: it counts as a new login for sensitive actions (researcher/auth.ts). */
export async function recordPinStepUp(db: Db, sessionId: number, at: Date): Promise<void> {
  await db.update(sessions).set({ pinAt: at }).where(eq(sessions.id, sessionId));
}

/** Ends a session; null if there was no such session. */
export async function deleteSession(db: Db, key: string): Promise<EndedSession | null> {
  const [ended] = await db
    .delete(sessions)
    .where(eq(sessions.keyHash, sha256Hex(key)))
    .returning(endedSession);
  return ended ?? null;
}

/** A user's live session, as they see it in their list. */
export interface UserSession {
  id: number;
  device: string | null;
  created: Date;
  lastActive: Date;
  mfa: boolean;
  address: string | null;
}

/** A user's live sessions, the latest activity first. */
export async function listUserSessions(db: Db, userId: number, limits: LoginLimits): Promise<UserSession[]> {
  return db
    .select({
      id: sessions.id,
      device: sessions.device,
      created: sessions.created,
      lastActive: sessions.lastActiveAt,
      mfa: sessions.mfa,
      address: sessions.address,
    })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), live(limits)))
    .orderBy(desc(sessions.lastActiveAt), desc(sessions.id));
}

/** Ends one of a user's sessions; null if they have no such session. */
export async function endUserSession(db: Db, userId: number, id: number): Promise<EndedSession | null> {
  const [ended] = await db
    .delete(sessions)
    .where(and(eq(sessions.id, id), eq(sessions.userId, userId)))
    .returning(endedSession);
  return ended ?? null;
}

/** Ends all of a user's sessions but `keep` (the one asking). */
export async function endOtherUserSessions(db: Db, userId: number, keep: number): Promise<EndedSession[]> {
  return db
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), ne(sessions.id, keep)))
    .returning(endedSession);
}

/** Removes the sessions that have ended: at each login, and every hour (`sweepExpiredSessions`). */
export async function deleteExpiredSessions(db: Db, limits: LoginLimits): Promise<EndedSession[]> {
  return db
    .delete(sessions)
    .where(not(live(limits)!))
    .returning(endedSession);
}

const SWEEP_EVERY_MS = 60 * 60_000;

/**
 * Removes ended sessions every hour, so their records don't wait for the
 * next login; `onEnded` gets them (to revoke their tokens). Also removes AI
 * assistants that registered themselves and never got a key
 * (shared/oauthClients.ts), and does the rest of the hourly work `also`
 * gives (index.ts: old logs, keys' activity). Returns how to stop.
 */
export function sweepExpiredSessions(
  db: Db,
  limits: LoginLimits,
  onEnded: (ended: EndedSession[]) => void,
  everyMs = SWEEP_EVERY_MS,
  also: (() => Promise<unknown>)[] = [],
): () => void {
  // One step after another: run together, they lock the same rows (keys' activity, OAuth clients' keys) in turn.
  // A step that fails is logged, and the next ones still run.
  const steps = [() => deleteExpiredSessions(db, limits).then(onEnded), () => deleteUnusedOAuthClients(db), ...also];
  const sweep = () =>
    void (async () => {
      for (const step of steps) await step().catch((error: unknown) => console.error("The hourly sweep failed", error));
    })();
  const timer = setInterval(sweep, everyMs);
  return () => clearInterval(timer);
}
