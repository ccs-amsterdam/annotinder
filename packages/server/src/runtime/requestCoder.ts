import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { own, signsIn, type Role, type SignIn } from "@annotinder/contracts";
import { sql } from "drizzle-orm";
import { row } from "../db/index.js";
import { studyRole } from "../db/sql.js";
import type { Server } from "../context.js";
import { SESSION_COOKIE } from "../researcher/login.js";
import { recordedAddress } from "../shared/clientAddress.js";
import { deviceDetails } from "../shared/devices.js";
import { HttpError } from "../shared/http.js";
import { isActivity, type SessionUser } from "../shared/sessions.js";
import { sessionUser } from "../shared/sessionTokens.js";
import { isPreviewId, type Proof } from "./registry.js";
import type { DeploymentRuntime } from "./runtime.js";
import { coderKey, newDeviceId, nothingHere, possibleCoderKeys, readDevice, writeDevice } from "./session.js";
import { coderBlocked } from "./startSession.js";
import type { Coder, CoderLogin, ResolvedCoder } from "./types.js";

// A coder request, step by step (coder.ts): the deployment's runtime, the
// version the client works with, and the coder the request is from.

/** The deployment version the client's design belongs to (contracts SessionResponse.version). */
const VERSION_HEADER = "x-annotinder-version";

/** A request without a session here asks for one: counted per address (rate limit `newSessions`), 429 past it. */
async function countNewSession(server: Server, c: Context): Promise<void> {
  await server.rateLimiter?.countAddress("newSessions", c);
}

/**
 * The runtime of the request's deployment, for a request that belongs
 * there (`Deployments.admit`; one that doesn't, a guessed link or id,
 * counts as asking for a new session), as current as the database
 * (`refresh`: a suspended or deleted study answers no more).
 */
export async function loadRuntime(server: Server, c: Context, proof: Proof): Promise<DeploymentRuntime> {
  let runtime: DeploymentRuntime;
  try {
    runtime = await server.deployments.admit(c.req.param("deployment")!, proof);
  } catch (error) {
    if (error instanceof HttpError && (error.status === 404 || error.status === 401)) await countNewSession(server, c);
    throw error;
  }
  await runtime.refresh();
  return runtime;
}

/** What a request shows to belong to a deployment, before its runtime is loaded: its link, its device and its login. */
export async function proofOf(server: Server, c: Context): Promise<Proof> {
  const device = readDevice(c);
  const deploymentId = c.req.param("deployment")!;
  return {
    linkSecret: c.req.header("x-link-secret"),
    deviceKeys: device ? await possibleCoderKeys(device, deploymentId, urlParamsOf(c)) : [],
    login: loginOf(server, c),
  };
}

/**
 * Reads the request's login (the same as researchers', docs/coder-identity.md
 * §5) when asked, if its address is confirmed (`withVerifiedEmail`). Never
 * in previews.
 */
function loginOf(server: Server, c: Context): (() => Promise<CoderLogin | null>) | undefined {
  if (isPreviewId(c.req.param("deployment")!)) return undefined;
  const read = loginReader(server, c);
  return read && (async () => withVerifiedEmail(server, await read()));
}

/**
 * Reads the login of a coder's request, if it has a login cookie: the
 * request is activity, as a researcher's (shared/sessions.ts), and the
 * session is checked with the provider (shared/sessionTokens.ts). Coding
 * doesn't need the login once the device has the coder's session: it goes
 * on when the login ends.
 */
export function loginReader(server: Server, c: Context): (() => Promise<SessionUser | null>) | undefined {
  const cookie = getCookie(c, SESSION_COOKIE);
  if (!cookie) return undefined;
  const address = recordedAddress(c, server.trustProxy);
  return () => sessionUser(server, cookie, { active: isActivity(c.req.method), address });
}

/**
 * The login, if its email address may name a coder: one the provider
 * confirmed (or `AUTH_INSECURE_DISABLE_EMAIL_VERIFICATION`). A login whose
 * address the provider no longer confirms signs in as no one.
 */
export function withVerifiedEmail(server: Server, user: SessionUser | null): SessionUser | null {
  return user && (user.emailVerified || server.insecure.disableEmailVerification) ? user : null;
}

/**
 * The request's login for a step that needs one (`needed`: what logging in
 * is for): 401 `auth_required` without a login, 403 `email_not_allowed`
 * when its address isn't confirmed (any more).
 */
export async function verifiedLogin(server: Server, c: Context, needed: string): Promise<SessionUser> {
  const user = (await loginReader(server, c)?.()) ?? null;
  if (!user) throw new HttpError(401, `Log in to ${needed}`, "auth_required");
  const verified = withVerifiedEmail(server, user);
  if (!verified) throw new HttpError(403, "Your login's email address isn't verified", "email_not_allowed");
  return verified;
}

/**
 * Whether the request's login (if it has a login cookie) has a role in the
 * study (docs/coder-identity.md §5): a researcher opening its link.
 */
function researcherReader(server: Server, c: Context, studyId: number): (() => Promise<boolean>) | undefined {
  const read = loginReader(server, c);
  if (!read) return undefined;
  return async () => {
    const user = await read();
    if (!user) return false;
    const found = await row<{ role: Role | null }>(server.db, sql`SELECT ${studyRole(studyId, user.id)} AS role`);
    return Boolean(found?.role);
  };
}

/** Coder paths that don't depend on the design (`versionGuard`). */
const WITHOUT_DESIGN = /\/(session|events|continue|continue\/new|devices|devices\/\d+)$/;

/**
 * The client works with the design of the version it loaded; after a
 * deploy it must load the session again (409 `design_changed`). The session
 * the continue link and the devices don't depend on the design.
 */
export function versionGuard(c: Context, runtime: DeploymentRuntime): void {
  const version = c.req.header(VERSION_HEADER);
  const exempt = WITHOUT_DESIGN.test(c.req.path);
  if (version !== undefined && version !== String(runtime.version) && !exempt) {
    throw new HttpError(409, "A new version of the study was deployed", "design_changed");
  }
}

/**
 * What a coder who can't go on (blocked, or their time to finish is over)
 * can still ask (docs/coder-identity.md §2, "The study's coders"): their
 * session (with the message), the live updates (to hear of an unblock or a
 * later time limit), Stop for good (`/quit`, for the deletion key), and the
 * continue link and devices. Asking for deletion and redeeming a continue
 * link need no session.
 */
const CLOSED_MAY = /\/(session|events|quit|continue|continue\/new|devices|devices\/\d+)$/;

/** The other requests of a coder who can't go on: 403 `coder_blocked` (with their message) or `time_up`. */
export function closedGuard(c: Context, runtime: DeploymentRuntime, coder: Coder): void {
  if (CLOSED_MAY.test(c.req.path)) return;
  if (coder.blocked) throw coderBlocked(coder.blockMessage);
  if (runtime.timeIsUp(coder)) throw new HttpError(403, "The time to finish this study is over", "time_up");
}

/**
 * The coder a request is from: the device's session in this deployment
 * (docs/coder-identity.md §4), started on the first request. A login
 * whose address is a coder of the study is that coder (§5); on a link
 * without sign-in it never names the session, and the person is asked
 * first (`researcherReader`, `x-anonymous-start`). `signIn`: how signing
 * in stands in this session (`GET /session`): by how its coder joined.
 * `newSession`: this request started the session. `start: false`: a
 * request that never starts one (404 `link_not_found` instead).
 */
export async function resolveRequestCoder(
  server: Server,
  c: Context,
  runtime: DeploymentRuntime,
  { start = true }: { start?: boolean } = {},
): Promise<ResolvedCoder & { signIn: SignIn; newSession: boolean }> {
  const deploymentId = c.req.param("deployment")!;
  const linkSecret = c.req.header("x-link-secret");
  const urlParams = urlParamsOf(c);
  // The device's key is the hash of the device id, the deployment and the
  // participant id the link carries (a device keeps a session per participant id).
  const existingDevice = readDevice(c);
  const device = existingDevice ?? newDeviceId();
  const participant = participantFromUrl(runtime, urlParams);
  const key = await coderKey(device, deploymentId, participant);
  // Without a participant id now: a coder who joined with one is still found on their device
  const otherKeys = participant ? [] : await possibleCoderKeys(device, deploymentId, urlParams);
  const preview = isPreviewId(deploymentId);
  let newSession = false;
  const resolved = await runtime.resolveCoder({
    coderKey: key,
    otherKeys: otherKeys.filter((other) => other !== key),
    linkSecret,
    urlParams,
    // The coder asked for a new session (a coder who already has one elsewhere)
    newSession: c.req.header("x-new-session") === "1",
    device: deviceDetails(c.req.header("user-agent")),
    // Read only when it matters: on a device without a session here, or to follow the login
    login: loginOf(server, c),
    // A link without sign-in: whether the login is a researcher of the study, read only when a session would start
    researcher: runtime.loginRequired || preview ? undefined : researcherReader(server, c, runtime.studyId),
    researcherCodes: c.req.header("x-researcher-codes") === "1",
    anonymousStart: c.req.header("x-anonymous-start") === "1",
    beforeNewSession: () => {
      if (!start) throw nothingHere();
      newSession = true;
      return countNewSession(server, c);
    },
    // "Sign in with another account": the device follows the login's account
    followLogin: !preview && c.req.header("x-use-login") === "1",
  });
  // Only once the coder was accepted (a link may be invalid or used up).
  if (device !== existingDevice) writeDevice(c, device);
  const signIn = !preview && signsIn(resolved.coder.joinedBy);
  return { ...resolved, signIn: signIn ? "required" : "none", newSession };
}

/** The page's query parameters (`x-url-params`): the link's participant id and the design's URL parameters. */
export function urlParamsOf(c: Context): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(c.req.header("x-url-params") ?? ""));
}

/** The participant id the link's URL parameter carries (`participantParam`), if any. */
export function participantFromUrl(runtime: DeploymentRuntime, urlParams: Record<string, string>): string | undefined {
  const param = runtime.participantParam;
  return param ? own(urlParams, param)?.trim() || undefined : undefined;
}
