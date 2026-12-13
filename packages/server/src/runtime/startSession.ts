import type { DeviceDetails } from "../shared/devices.js";
import { DEFAULT_BLOCK_MESSAGE, joinSignup, linkMaxCoders, type LinkJoin } from "@annotinder/contracts";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { type Db } from "../db/index.js";
import { sessionDevices, coderSessions, coders, links } from "../db/schema/index.js";
import { type SessionRow } from "../shared/coders.js";
import { HttpError } from "../shared/http.js";
import { linkParticipantId, sessionValues, type SessionRules } from "./sessionValues.js";
import { signUpCoder } from "../shared/join.js";
import { coderOfEmail, confirmCoderEmail, linkCoder, type StudyCoder } from "../shared/studyCoders.js";
import { nothingHere } from "./session.js";
import type { ResolveCoderRequest } from "./types.js";
import { advisoryLock } from "../db/locks.js";

// Starting a coder's session (docs/coder-identity.md §4-5): the session a
// device has, the session of the coder the login is, or a new one by how
// coders join now.

/**
 * The most sessions one coder id has in a study. A new session of a known
 * coder (`x-new-session`) doesn't use up the link, so without this one
 * participant could fill a study with sessions.
 */
export const MAX_SESSIONS_PER_CODER = 5;

/** A session with its coder, and the device row it was found by or started on. */
export interface Started {
  session: SessionRow;
  coder: StudyCoder;
  deviceId: number;
}

/**
 * The session a device has in this study, if any: by the first of its keys
 * that has one (`keys`, the request's own first).
 */
export async function knownCoder(db: Db, studyId: number, keys: string[]): Promise<Started | null> {
  const found = await db
    .select({ session: coderSessions, coder: coders, deviceId: sessionDevices.id, key: sessionDevices.keyHash })
    .from(sessionDevices)
    .innerJoin(coderSessions, eq(coderSessions.id, sessionDevices.sessionId))
    .innerJoin(coders, and(eq(coders.studyId, coderSessions.studyId), eq(coders.coder, coderSessions.coder)))
    .where(inArray(sessionDevices.keyHash, keys));
  const known = keys.flatMap((key) => found.filter((f) => f.key === key))[0];
  if (known && known.session.studyId !== studyId)
    throw new HttpError(403, "This session belongs to another study", "coder_key_invalid");
  return known ? { session: known.session, coder: known.coder, deviceId: known.deviceId } : null;
}

/**
 * Adds a device's key to a session (or moves it there from another one);
 * returns the device row. `sameDeviceAs`: the row of the device's other key
 * (`session_devices.same_device_as`).
 */
export async function addDevice(
  db: Db,
  studyId: number,
  sessionId: number,
  coderKey: string,
  device: DeviceDetails = { type: null, browser: null, os: null },
  sameDeviceAs: number | null = null,
): Promise<number> {
  const [added] = await db
    .insert(sessionDevices)
    .values({
      studyId,
      sessionId,
      keyHash: coderKey,
      sameDeviceAs,
      deviceType: device.type,
      browser: device.browser,
      os: device.os,
    })
    .onConflictDoUpdate({
      target: sessionDevices.keyHash,
      set: { sessionId: sql`excluded.session_id`, sameDeviceAs: sql`excluded.same_device_as` },
    })
    .returning({ id: sessionDevices.id });
  return added!.id;
}

/** Who opened the link: their verified login, and whether they are a researcher of the study. */
export interface Opener {
  login: { email: string; name?: string | null } | null;
  researcher: boolean;
}

/** The coder is blocked: what they ask is refused with the researchers' message (or the default). */
export const coderBlocked = (message: string | null) =>
  new HttpError(403, message ?? DEFAULT_BLOCK_MESSAGE, "coder_blocked");

/**
 * The session of a device that has none here (docs/coder-identity.md §5).
 * A login whose address is a coder of the study is that coder, however
 * coders join now: once in, always in. Anyone else comes in as new coders
 * do (`SessionRules.join`): signed in, or by the link, and gets units the
 * link's way.
 */
export async function findOrCreateCoder(
  db: Db,
  studyId: number,
  request: ResolveCoderRequest,
  opener: Opener,
): Promise<Started> {
  const rules = request.sessionRules;
  if (!rules) throw nothingHere();
  const { login } = opener;
  const mine = login && (await coderOfEmail(db, studyId, login.email));
  if (mine) return signedInSession(db, studyId, request, rules, mine, login);
  if (!rules.join.signIn) return linkSession(db, studyId, request, rules, rules.join, opener);
  if (!login) throw new HttpError(401, "This study requires login", "auth_required");
  // Checked before anyone is made a coder: a link that doesn't start sessions signs nobody up
  const link = await openLink(db, studyId, request);
  const signedUp = await signUpCoder(db, studyId, login.email, joinSignup(rules.join), link.distribution);
  return signedInSession(db, studyId, request, rules, signedUp, login);
}

/**
 * The session of a coder who signs in (one each, also when a new one is
 * asked for): theirs, or their first, started from the link. A coder with a
 * set of their own starts only once they have one (403 `email_not_allowed`).
 */
async function signedInSession(
  db: Db,
  studyId: number,
  request: ResolveCoderRequest,
  rules: SessionRules,
  coder: StudyCoder,
  login: { email: string; name?: string | null },
): Promise<Started> {
  await confirmCoderEmail(db, studyId, coder.coder, login);
  const { coderKey, device } = request;
  await lockCoder(db, studyId, coder.coder);
  const mine = await sessionOfCoder(db, studyId, coder.coder);
  // A blocked coder still opens their session (to see the message, stop, ask for deletion), but starts none
  if (mine) return { session: mine, coder, deviceId: await addDevice(db, studyId, mine.id, coderKey, device) };
  if (coder.blockedAt) throw coderBlocked(coder.blockMessage);
  const link = await openLink(db, studyId, request);
  if (coder.distribution === "own" && !rules.ownCoders.includes(coder.coder))
    throw new HttpError(403, "This email address has no access to this study", "email_not_allowed");
  const session = { ...sessionValues(rules, request.urlParams ?? {}), coder: coder.coder };
  if (request.paused) throw new HttpError(409, "This study is paused", "study_paused");
  await countLinkUse(db, link.id);
  const [created] = await db
    .insert(coderSessions)
    .values({ studyId, email: login.email.toLowerCase(), coder: coder.coder, linkId: link.id, session })
    .returning();
  return { session: created!, coder, deviceId: await addDevice(db, studyId, created!.id, coderKey, device) };
}

/**
 * A session started by the link, without signing in: of the coder with the
 * link's participant id (found ignoring case, one request at a time per id,
 * and made the first time), or of a new coder. A participant id is a label,
 * never a credential: a new device for a known coder gets a *new* session,
 * and only when asked for. Someone who is signed in is asked first: a
 * researcher of the study (409 `researcher_link`), anyone else that they
 * take part anonymously (409 `anonymous_start`). Their login never names
 * the session.
 */
async function linkSession(
  db: Db,
  studyId: number,
  request: ResolveCoderRequest,
  rules: SessionRules,
  join: LinkJoin,
  { login, researcher }: Opener,
): Promise<Started> {
  const { coderKey, device } = request;
  const link = await openLink(db, studyId, request);
  const values = sessionValues(rules, request.urlParams ?? {});
  const participantId = linkParticipantId(join, request.urlParams ?? {});
  if (participantId !== null) await advisoryLock(db, `participant:${studyId}:${participantId.toLowerCase()}`);
  const coder = await linkCoder(db, studyId, participantId, link.distribution);
  if (coder.blockedAt) throw coderBlocked(coder.blockMessage);
  const coderHasSession = await coderHasSessions(db, studyId, request, coder.coder);
  if (request.paused) throw new HttpError(409, "This study is paused", "study_paused");
  if (researcher && !request.researcherCodes) throw researcherLink(studyId);
  if (login && !researcher && !request.anonymousStart) throw anonymousStart(login.email);
  // A new session of a known coder is the same person: it doesn't use up the link.
  if (!coderHasSession) await countLinkUse(db, link.id, linkMaxCoders(join));
  const session = { ...values, coder: coder.coder };
  const [created] = await db
    .insert(coderSessions)
    .values({ studyId, email: null, coder: coder.coder, linkId: link.id, session, researcher })
    .returning();
  // A new session on a device that had one (`newSession`): the device moves to the new one.
  return { session: created!, coder, deviceId: await addDevice(db, studyId, created!.id, coderKey, device) };
}

/**
 * A researcher of the study on its link without sign-in is asked first (409
 * `researcher_link`, docs/coder-identity.md §5): the client offers the
 * study's preview (by `studyId`), or coding anyway.
 */
function researcherLink(studyId: number): HttpError {
  const message = "You're a researcher in this study: answers here count as a real coder";
  return new HttpError(409, message, "researcher_link", undefined, { studyId });
}

/**
 * Someone signed in on a link without sign-in is told first that they take
 * part anonymously (409 `anonymous_start`, with their address): nothing is
 * stored until they choose to start.
 */
function anonymousStart(email: string): HttpError {
  const message = `You're signed in as ${email}, but in this study you take part anonymously`;
  return new HttpError(409, message, "anonymous_start", undefined, { email });
}

/** One request at a time per coder, until the transaction ends. */
const lockCoder = (db: Db, studyId: number, coder: string) => advisoryLock(db, `coder:${studyId}:${coder}`);

/** The latest session of a coder in this study. */
async function sessionOfCoder(db: Db, studyId: number, coder: string): Promise<SessionRow | undefined> {
  const [found] = await db
    .select()
    .from(coderSessions)
    .where(and(eq(coderSessions.studyId, studyId), eq(coderSessions.coder, coder)))
    .orderBy(sql`${coderSessions.id} DESC`)
    .limit(1);
  return found;
}

/**
 * The request's link, if it starts sessions. Link problems: 404 (no such
 * link) or 403 (no new sessions), never 401, which only means "log in"
 * (`auth_required`).
 */
async function openLink(db: Db, studyId: number, request: ResolveCoderRequest) {
  if (!request.linkSecret) throw nothingHere();
  const [link] = await db.select().from(links).where(eq(links.secret, request.linkSecret));
  if (!link || link.studyId !== studyId) throw nothingHere();
  // Revoked or retired: no new sessions, also not for a known coder (existing sessions go on).
  if (link.revokedAt !== null) throw new HttpError(403, "This link has been revoked", "link_revoked");
  if (link.retiredAt !== null) throw new HttpError(403, "This link is no longer active", "link_inactive");
  return link;
}

/**
 * Whether the coder id has sessions in the study already: then a new one
 * needs asking for (409 `coder_has_session`), and there is a most (403
 * `coder_session_limit`).
 */
async function coderHasSessions(
  db: Db,
  studyId: number,
  request: ResolveCoderRequest,
  coder: string,
): Promise<boolean> {
  // One at a time per coder id, so parallel requests can't pass the most sessions together
  await lockCoder(db, studyId, coder);
  const count = await db.$count(coderSessions, and(eq(coderSessions.studyId, studyId), eq(coderSessions.coder, coder)));
  if (count > 0 && !request.newSession) {
    throw new HttpError(409, "This coder already has a session on another device", "coder_has_session");
  }
  if (count >= MAX_SESSIONS_PER_CODER) {
    throw new HttpError(403, "This coder has started too many sessions", "coder_session_limit");
  }
  return count > 0;
}

/**
 * Counts a new coder on the link. Checked and counted in one statement, so
 * concurrent coders can't overrun the link's most coders (`maxCoders`: of
 * those who join by it without signing in; docs/architecture.md §5).
 */
async function countLinkUse(db: Db, linkId: number, maxCoders?: number): Promise<void> {
  const used = await db
    .update(links)
    .set({ uses: sql`${links.uses} + 1` })
    .where(and(eq(links.id, linkId), maxCoders === undefined ? undefined : lt(links.uses, maxCoders)))
    .returning({ id: links.id });
  if (used.length === 0) throw new HttpError(403, "This link has been used up", "link_used_up");
}
