import type { DeviceDetails } from "../shared/devices.js";
import { handsOutSets, linkMaxCoders } from "@annotinder/contracts";
import { and, eq, lt, sql } from "drizzle-orm";
import { type Db } from "../db/index.js";
import { sessionDevices, coderSessions, links } from "../db/schema/index.js";
import { type CoderRow } from "../shared/coders.js";
import { HttpError } from "../shared/http.js";
import {
  runtimeInvite,
  sessionValues,
  type SessionCoder,
  type SessionLogin,
  type SessionRules,
} from "./sessionValues.js";
import { coderOfEmail, confirmCoderEmail, crowdCoder } from "../shared/studyCoders.js";
import { nothingHere } from "./session.js";
import { checkNewCoder } from "../shared/limits.js";
import type { ResolveCoderRequest } from "./types.js";
import { advisoryLock } from "../db/locks.js";
import { claimNextSet, signUpExpert, studyFull } from "../shared/setHandout.js";
import { bumpRevision } from "../shared/deployments.js";

// Starting a coder's session (docs/coder-identity.md §4-5): the session a
// device has, or a new one from its link.

/**
 * The most sessions one coder id has in a study. A new session of a known
 * coder (`x-new-session`) doesn't use up the link, so without this one
 * participant could fill a study with sessions.
 */
export const MAX_SESSIONS_PER_CODER = 5;

/** A device's session: the coder and the device row. */
export interface KnownCoder {
  coder: CoderRow;
  deviceId: number;
}

/** The session a device key has in this study, if any. */
export async function knownCoder(db: Db, studyId: number, coderKey: string): Promise<KnownCoder | null> {
  const [known] = await db
    .select({ coder: coderSessions, deviceId: sessionDevices.id })
    .from(sessionDevices)
    .innerJoin(coderSessions, eq(coderSessions.id, sessionDevices.sessionId))
    .where(eq(sessionDevices.keyHash, coderKey));
  if (known && known.coder.studyId !== studyId)
    throw new HttpError(403, "This session belongs to another study", "coder_key_invalid");
  return known ?? null;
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

/** A started session: its row and the device's; `admitted`: the coder signed up or got a set just now (the deployment's revision was bumped). */
type Started = { row: CoderRow; deviceId: number; admitted?: boolean };

/** Who opened the link: an expert coder's login, and whether they are a researcher of the study (a crowd's link). */
export interface Opener {
  login: { email: string; name?: string | null } | null;
  researcher: boolean;
}

/**
 * A new device's session: an expert coder's, found by their login (one
 * session each, also when a new one is asked for), or one created from the link.
 */
export async function findOrCreateCoder(
  db: Db,
  studyId: number,
  request: ResolveCoderRequest,
  { login, researcher }: Opener,
): Promise<Started> {
  const { coderKey, device } = request;
  // A login is an expert coder's: the coder with its address (which the login confirms)
  const signedIn = login && {
    email: login.email,
    name: login.name ?? null,
    coder: await coderOfEmail(db, studyId, login.email),
  };
  if (signedIn?.coder) await confirmCoderEmail(db, studyId, signedIn.coder, signedIn.email);
  const mine = signedIn?.coder ? await sessionOfCoder(db, studyId, signedIn.coder) : undefined;
  if (mine) return { row: mine, deviceId: await addDevice(db, studyId, mine.id, coderKey, device) };
  const link = await openLink(db, studyId, request);
  const rules = request.sessionRules ?? { item: null, coders: [] };
  const admitted = await admitExpert(db, studyId, rules, signedIn);
  // A participant id is a label, never a credential: a new device for a
  // known coder gets a *new* session, and only when asked for.
  const values = sessionValues(admitted?.rules ?? rules, request.urlParams ?? {}, signedIn);
  const coder = await studyCoder(db, studyId, values.coder);
  const session = { ...values.session, coder };
  const coderHasSession = await coderHasSessions(db, studyId, request, coder);
  if (request.paused) throw new HttpError(409, "This study is paused", "study_paused");
  if (researcher && !request.researcherCodes) throw researcherLink(studyId);
  await checkNewCoder(db, studyId);
  // A new session of a known coder is the same person: it doesn't use up the link.
  if (!coderHasSession) await countLinkUse(db, link.id, request);
  const [created] = await db
    .insert(coderSessions)
    .values({ studyId, email: signedIn?.email.toLowerCase() ?? null, coder, linkId: link.id, session, researcher })
    .returning();
  // A new session on a device that had one (`newSession`): the device moves to the new one.
  const deviceId = await addDevice(db, studyId, created!.id, coderKey, device);
  return { row: created!, deviceId, admitted: admitted !== null };
}

/**
 * Where the study lets expert coders sign up or hands sets out as they come
 * (`coderSignup`): an address that isn't an expert coder's signs up
 * (`signUpExpert`), and a coder who codes their own units but has no set
 * gets the next one nobody has (`claimNextSet`; none left: 403
 * `study_full`). Returns the rules with them in it, and bumps the
 * deployment's revision; null when nothing changed.
 */
async function admitExpert(
  db: Db,
  studyId: number,
  rules: SessionRules,
  signedIn: SessionLogin | null,
): Promise<{ rules: SessionRules } | null> {
  const signup = rules.signup;
  if (!signup || !signedIn || runtimeInvite(rules.item).mode !== "coders") return null;
  let changed = false;
  if (!signedIn.coder && signup.open) {
    signedIn.coder = await signUpExpert(db, studyId, signedIn, signup);
    changed = true;
  }
  const coder = signedIn.coder;
  const needsSet = coder && rules.coders !== null && !rules.coders.includes(coder) && handsOutSets(signup);
  if (needsSet) {
    if (!(await claimNextSet(db, studyId, coder, signup))) throw studyFull();
    rules = { ...rules, coders: [...rules.coders!, coder] };
    changed = true;
  }
  if (!changed) return null;
  await bumpRevision(db, studyId);
  return { rules };
}

/**
 * A researcher of the study on its crowd link is asked first (409
 * `researcher_link`, docs/coder-identity.md §5): the client offers the
 * study's preview (by `studyId`), or coding anyway.
 */
function researcherLink(studyId: number): HttpError {
  const message = "You're a researcher in this study: answers here count as a real coder";
  return new HttpError(409, message, "researcher_link", undefined, { studyId });
}

/**
 * The study's coder a new session is of (`coders`, the session's `coder`).
 * Expert coders exist (the researchers made them). A crowd's coder is found
 * by the link's participant id (ignoring case), one request at a time per
 * id, and made the first time it starts a session; without a participant
 * id every session has a coder of its own.
 */
async function studyCoder(db: Db, studyId: number, who: SessionCoder): Promise<string> {
  if ("expert" in who) return who.expert;
  if (who.participantId !== null) await advisoryLock(db, `participant:${studyId}:${who.participantId.toLowerCase()}`);
  return crowdCoder(db, studyId, who.participantId);
}

/** One request at a time per coder, until the transaction ends. */
const lockCoder = (db: Db, studyId: number, coder: string) => advisoryLock(db, `coder:${studyId}:${coder}`);

/** The latest session of a coder in this study. */
async function sessionOfCoder(db: Db, studyId: number, coder: string): Promise<CoderRow | undefined> {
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
 * concurrent coders can't overrun a crowd's most coders (per link,
 * docs/architecture.md §5).
 */
async function countLinkUse(db: Db, linkId: number, request: ResolveCoderRequest): Promise<void> {
  const maxCoders = linkMaxCoders(request.sessionRules?.item);
  const used = await db
    .update(links)
    .set({ uses: sql`${links.uses} + 1` })
    .where(and(eq(links.id, linkId), maxCoders === undefined ? undefined : lt(links.uses, maxCoders)))
    .returning({ id: links.id });
  if (used.length === 0) throw new HttpError(403, "This link has been used up", "link_used_up");
}
