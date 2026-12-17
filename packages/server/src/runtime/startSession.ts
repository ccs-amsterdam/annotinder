import type { DeviceDetails } from "../shared/devices.js";
import { DEFAULT_BLOCK_MESSAGE } from "@annotinder/contracts";
import { and, eq, inArray, sql } from "drizzle-orm";
import { type Db } from "../db/index.js";
import { sessionDevices, coderSessions, coders, links } from "../db/schema/index.js";
import { type SessionRow } from "../shared/coders.js";
import { HttpError } from "../shared/http.js";
import { coderDetailValues, linkParticipantId, sessionValues, type SessionRules } from "./sessionValues.js";
import { coderOfUser, confirmCoder, linkCoder, type StudyCoder } from "../shared/studyCoders.js";
import { coderLeft, mayJoin, noAccess } from "../shared/joining.js";
import { claimLinkStudy } from "../shared/claimLinks.js";
import { studyContact } from "../shared/studies.js";
import { nothingHere } from "./session.js";
import type { CoderLogin, ResolveCoderRequest } from "./types.js";
import { advisoryLock } from "../db/locks.js";

// Starting a coder's session (docs/coder-identity.md §4-5): the session a
// device has, the session of the team's coder the login is (who joined),
// or a crowd's new one.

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
  login: CoderLogin | null;
  researcher: boolean;
}

/** The coder is blocked: what they ask is refused with the researchers' message (or the default). */
export const coderBlocked = (message: string | null) =>
  new HttpError(403, message ?? DEFAULT_BLOCK_MESSAGE, "coder_blocked");

/**
 * The session of a device that has none here (docs/coder-identity.md §5).
 * A team's coders sign in: a login that is one of them who joined is that
 * coder (401 `auth_required` without a login); a claim link opened as the
 * study's link goes to the claim page (409 `claim_link`); one who may join but hasn't
 * gets 409 `join_required` (the join screen comes first), one who left 403
 * `coder_left`, anyone else 403 `email_not_allowed`. A crowd's coders come
 * by the link.
 */
export async function findOrCreateCoder(
  db: Db,
  studyId: number,
  request: ResolveCoderRequest,
  opener: Opener,
): Promise<Started> {
  const rules = request.sessionRules;
  if (!rules) throw nothingHere();
  if (rules.kind === "crowd") return linkSession(db, studyId, request, rules, opener);
  const { login } = opener;
  const mine = login && (await coderOfUser(db, studyId, login.id));
  if (!mine && (await opensAsClaimLink(db, studyId, request.linkSecret))) throw claimLink();
  if (!login) throw new HttpError(401, "This study requires login", "auth_required");
  if (mine?.leftAt) throw coderLeft();
  if (mine?.joinedAt) return signedInSession(db, studyId, request, rules, mine, login);
  if (mine) throw joinRequired();
  // Without a link that starts sessions, nothing here (404), as for anyone
  await openLink(db, studyId, request);
  if (await mayJoin(db, studyId, login, request.linkSecret)) throw joinRequired();
  throw noAccess();
}

/** Whether the link the request came with is a claim link of the study's coder (a personal link from 0.10 is). */
async function opensAsClaimLink(db: Db, studyId: number, secret: string | undefined): Promise<boolean> {
  return secret !== undefined && (await claimLinkStudy(db, secret)) === studyId;
}

/** 409 `claim_link`: the link opens as a claim link (`/code/<deployment>/join?key=<secret>`). */
const claimLink = () => new HttpError(409, "This is a claim link: sign in to join as its coder", "claim_link");

/** 409 `join_required`: the login may join the team's study, on the join screen first. */
const joinRequired = () => new HttpError(409, "Join the study first", "join_required");

/** 403 `no_units_yet`: a team's coder whose units the researchers give has none yet. */
const noUnitsYet = () =>
  new HttpError(403, "You've joined. The researchers haven't given you units yet.", "no_units_yet");

/**
 * The session of a team's coder (one each, also when a new one is asked
 * for): theirs, or their first, started from the link. Where the
 * researchers assign units, a coder starts only once they have a set of
 * their own (403 `no_units_yet`).
 */
async function signedInSession(
  db: Db,
  studyId: number,
  request: ResolveCoderRequest,
  rules: SessionRules,
  coder: StudyCoder,
  login: CoderLogin,
): Promise<Started> {
  await confirmCoder(db, studyId, coder.coder, login);
  const { coderKey, device } = request;
  await lockCoder(db, studyId, coder.coder);
  const mine = await sessionOfCoder(db, studyId, coder.coder);
  // A blocked coder still opens their session (to see the message, stop, ask for deletion), but starts none
  if (mine) return { session: mine, coder, deviceId: await addDevice(db, studyId, mine.id, coderKey, device) };
  if (coder.blockedAt) throw coderBlocked(coder.blockMessage);
  const link = await openLink(db, studyId, request);
  if (rules.setPerCoder && !rules.ownCoders.includes(coder.coder)) throw noUnitsYet();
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
  { login, researcher }: Opener,
): Promise<Started> {
  const { coderKey, device } = request;
  const link = await openLink(db, studyId, request);
  const params = request.urlParams ?? {};
  const values = sessionValues(rules, params);
  const participantId = linkParticipantId(rules.participantParam, params);
  const details = coderDetailValues(rules, params);
  if (participantId !== null) await advisoryLock(db, `participant:${studyId}:${participantId.toLowerCase()}`);
  const personalIds = rules.participantParam?.personalData === true;
  const coder = await linkCoder(db, studyId, participantId, { urlDetails: details, personalIds });
  if (coder.blockedAt) throw coderBlocked(coder.blockMessage);
  const coderHasSession = await coderHasSessions(db, studyId, request, coder.coder);
  if (request.paused) throw new HttpError(409, "This study is paused", "study_paused");
  if (researcher && !request.researcherCodes) throw researcherLink(studyId);
  if (login && !researcher && !request.anonymousStart) throw anonymousStart(login.email);
  // A new session of a known coder is the same person: it doesn't use up the link.
  if (!coderHasSession) await countLinkUse(db, link.id);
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
  const message = "You're a researcher on this study: answers here count as a real coder";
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
 * needs asking for (409 `coder_has_session`, with the study's contact
 * person where it shows them), and there is a most (403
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
    const message = "This coder already has a session on another device";
    throw new HttpError(409, message, "coder_has_session", undefined, { contact: await studyContact(db, studyId) });
  }
  if (count >= MAX_SESSIONS_PER_CODER) {
    throw new HttpError(403, "This coder has started too many sessions", "coder_session_limit");
  }
  return count > 0;
}

/** Counts a new session on the link (`links.uses`). */
async function countLinkUse(db: Db, linkId: number): Promise<void> {
  await db
    .update(links)
    .set({ uses: sql`${links.uses} + 1` })
    .where(eq(links.id, linkId));
}
