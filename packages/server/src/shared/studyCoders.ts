import {
  CODER_SET,
  DEFAULT_BLOCK_MESSAGE,
  TEST_SET,
  coderDetailParams,
  coderGroups,
  coderNameProblem,
  duplicateCoders,
  listedCoders,
  nameOfLogin,
  SIGNS_IN,
  signsIn,
  unknownCoders,
  type CoderAccount,
  type CoderPatch,
  type CoderResponse,
  type CodersCreate,
  type CodersUpdate,
  type DeletionRequest,
  type JoinedBy,
  type SessionEnd,
  type UnassignedUnits,
} from "@annotinder/contracts";
import { and, asc, eq, inArray, isNotNull, isNull, notExists, or, sql, type SQL } from "drizzle-orm";
import { row, rows, type Db } from "../db/index.js";
import { advisoryLock } from "../db/locks.js";
import { anyOf, unitDeployed } from "../db/sql.js";
import { coderSessions, coders, deployments, studies, unitLeases } from "../db/schema/index.js";
import type { CoderLogin } from "../runtime/types.js";
import { dropUnusedShadowUsers, emailAtDomain, usersForEmails } from "./accounts.js";
import { HttpError } from "./http.js";
import { accessOf, accessRules, type AccessRules } from "./coders.js";
import { checkNewCoders } from "./limits.js";
import { deployedDesignItems } from "./designVersions.js";
import { randomCoderIds, randomPseudoId } from "./pseudoIds.js";
import { whoCodes } from "./studies.js";

// The study's coders (`coders`, docs/coder-identity.md §2): the researchers
// add a team's coders, who sign in, here, and anyone may join a team with
// self sign-up (`signUpCoder`); a crowd's are made when someone opens the
// link (`linkCoder`). A team's coder is linked to a login (`user_id`). A coder is known by a random id that never
// changes, and remembers how they joined (`joined_by`); their name and email
// address are personal data, and can change. A participant id doesn't
// change; it is pseudonymous unless the study marks it personal data
// (contracts `ParticipantParamSchema`).

/** A row of `coders`. */
export type StudyCoder = typeof coders.$inferSelect;

/** What a new coder has besides its id and pseudo-ID. */
type NewCoder = Pick<StudyCoder, "joinedBy"> &
  Partial<Pick<StudyCoder, "name" | "email" | "userId" | "participantId" | "urlDetails" | "joinedAt">>;

/** The ways of joining by the link, without sign-in (contracts `signsIn`). */
const BY_LINK: JoinedBy[] = ["participant_id", "public"];

/** The coders who sign in (`coders.joined_by`): a team's. */
export const signsInWhere = inArray(coders.joinedBy, [...SIGNS_IN]);

const lower = (text: string) => text.toLowerCase();

/** The study's coder with this id. */
export async function findCoder(db: Db, studyId: number, coder: string): Promise<StudyCoder | undefined> {
  const [found] = await db
    .select()
    .from(coders)
    .where(and(eq(coders.studyId, studyId), eq(coders.coder, coder)));
  return found;
}

/** The study's coders who sign in, with their names, email addresses and logins, in the order they were made. */
export function signInCoders(
  db: Db,
  studyId: number,
): Promise<{ coder: string; name: string | null; email: string | null; userId: number | null }[]> {
  return db
    .select({ coder: coders.coder, name: coders.name, email: coders.email, userId: coders.userId })
    .from(coders)
    .where(and(eq(coders.studyId, studyId), signsInWhere))
    .orderBy(asc(coders.created), asc(coders.coder));
}

/**
 * The id of the study's coder who signs in that a value names: by id, or
 * by email address (ignoring case) only for who may see coders' details
 * (`byEmail`): a coder set would tell others which coder has an address.
 */
export async function coderIdsOf(
  db: Db,
  studyId: number,
  byEmail: boolean,
): Promise<(value: string) => string | undefined> {
  const ids = new Map<string, string>();
  for (const c of await signInCoders(db, studyId)) {
    ids.set(c.coder, c.coder);
    if (byEmail && c.email) ids.set(c.email.toLowerCase(), c.coder);
  }
  return (value) => ids.get(value) ?? ids.get(value.toLowerCase());
}

/** One at a time per study: creating coders and changing their names, addresses or logins check what is there, then write. */
export const lockCoders = (db: Db, studyId: number) => advisoryLock(db, `coders:${studyId}`);

/** How often a coder whose id or pseudo-ID was taken is tried again with new ones. */
const INSERT_TRIES = 8;

/**
 * Inserts coders, each with a new random id and a pseudo-ID: their
 * participant id where it fits one (`participantPseudoId`) and isn't
 * personal data (`personalIds`), else random words (distinct within the
 * batch). In the order given: their `created`
 * follows it (lists show coders so). A row that doesn't go in because its
 * id or pseudo-ID was taken (the unique indexes say so) is tried again with
 * new ones (random words); one
 * whose email address or participant id is another coder's already
 * (ignoring case) refuses the whole batch: 409 `coder_exists`. Returns the
 * rows in the order given.
 */
export async function insertCoders(
  db: Db,
  studyId: number,
  wanted: NewCoder[],
  { personalIds = false }: { personalIds?: boolean } = {},
): Promise<StudyCoder[]> {
  const made = new Map<number, StudyCoder>();
  let left = wanted.map((_, i) => i);
  // One time for the batch, a microsecond apart in the order given (also for rows tried again)
  const at = (await row<{ now: string }>(db, sql`SELECT now()::text AS now`))!.now;
  for (let tried = 0; tried < INSERT_TRIES && left.length > 0; tried++) {
    const ids = randomCoderIds(left.length);
    const pseudoIds = distinctPseudoIds(left.length, tried);
    const values = left.map((i, n) => ({
      ...wanted[i]!,
      studyId,
      coder: ids[n]!,
      pseudoId: (tried === 0 && !personalIds && participantPseudoId(wanted[i]!)) || pseudoIds[n]!,
      created: sql`${at}::timestamptz + ${i}::int * interval '1 microsecond'`,
    }));
    // Any unique index: the id and pseudo-ID are tried again; an address or participant id is refused below
    const inserted = await db.insert(coders).values(values).onConflictDoNothing().returning();
    const byId = new Map(inserted.map((c) => [c.coder, c]));
    left = left.filter((i, n) => {
      const found = byId.get(values[n]!.coder);
      if (found) made.set(i, found);
      return !found;
    });
    if (left.length > 0)
      await refuseTakenDetails(
        db,
        studyId,
        left.map((i) => wanted[i]!),
      );
  }
  if (left.length > 0) throw new Error("Couldn't give new coders an id of their own: try again");
  return wanted.map((_, i) => made.get(i)!);
}

/** A new coder's participant id as their pseudo-ID, if it can be one (`coderNameProblem`); else null. */
function participantPseudoId(coder: NewCoder): string | null {
  const id = coder.participantId;
  return id && coderNameProblem(id) === null ? id : null;
}

/** `n` random pseudo-IDs, none twice; `taken`: how often these coders' pseudo-IDs were taken (`randomPseudoId`). */
function distinctPseudoIds(n: number, taken: number): string[] {
  const drawn = new Set<string>();
  while (drawn.size < n) drawn.add(randomPseudoId(taken));
  return [...drawn];
}

/** 409 `coder_exists` when a new coder's email address or participant id is another coder's (ignoring case). */
async function refuseTakenDetails(db: Db, studyId: number, rows: NewCoder[]): Promise<void> {
  const given = rows.flatMap((r) => [r.email, r.participantId]).filter((v): v is string => !!v);
  if (given.length === 0) return;
  const keys = given.map(lower);
  const found = await db
    .select({ email: coders.email, participantId: coders.participantId })
    .from(coders)
    .where(
      and(
        eq(coders.studyId, studyId),
        or(anyOf(sql`lower(${coders.email})`, keys), anyOf(sql`lower(${coders.participantId})`, keys)),
      ),
    );
  const theirs = new Set(found.flatMap((c) => [c.email, c.participantId]).flatMap((v) => (v ? [lower(v)] : [])));
  refuseTakenByOthers("email addresses or participant ids of other coders already", [
    ...new Set(given.filter((v) => theirs.has(lower(v)))),
  ]);
}

/**
 * Adds coders to a team by email address (`joined_by: invited`), with a
 * name or without, each linked to the login of their address
 * (`usersForEmails`). Refused as a whole for a crowd (400), when an address
 * is given twice or is another coder's already (ignoring case): 409, naming
 * them; or past the study's limits on coders (403 `limit_reached`).
 * Returns the new coders' ids, in the order given.
 */
export async function createCoders(db: Db, studyId: number, body: CodersCreate): Promise<string[]> {
  await lockCoders(db, studyId);
  await refuseCrowd(db, studyId);
  const existing = await db.select({ email: coders.email }).from(coders).where(eq(coders.studyId, studyId));
  const emails = body.coders.map((c) => c.email);
  refuseDuplicates("email addresses given twice", duplicateCoders(emails));
  refuseTakenByOthers(
    "email addresses of other coders already",
    duplicateCoders(emails, present(existing.map((c) => c.email))),
  );
  await checkNewCoders(db, studyId, { added: body.coders.length, code: "limit_reached" });
  const logins = await loginsFor(db, studyId, emails.map(lower));
  const created = await insertCoders(
    db,
    studyId,
    body.coders.map((c) => ({
      joinedBy: "invited" as const,
      name: c.name ?? null,
      email: lower(c.email),
      userId: logins.get(lower(c.email))!,
    })),
  );
  return created.map((c) => c.coder);
}

/**
 * The logins of these (lowercase) addresses (`usersForEmails`); 409
 * `coder_exists` for one that is a coder of the study already (but
 * `except`), by another address it has now.
 */
async function loginsFor(db: Db, studyId: number, emails: string[], except?: string): Promise<Map<string, number>> {
  const logins = await usersForEmails(db, emails);
  const theirs = await db
    .select({ userId: coders.userId })
    .from(coders)
    .where(
      and(
        eq(coders.studyId, studyId),
        anyOf(coders.userId, [...logins.values()]),
        except ? sql`${coders.coder} <> ${except}` : undefined,
      ),
    );
  const taken = new Set(theirs.map((c) => c.userId));
  refuseTakenByOthers(
    "email addresses whose account is another coder's already",
    emails.filter((e) => taken.has(logins.get(e)!)),
  );
  return logins;
}

/** Links the study's coders who sign in and have an address but no login to the login of their address (an imported study). */
export async function linkCodersByEmail(db: Db, studyId: number): Promise<void> {
  const unlinked = and(eq(coders.studyId, studyId), signsInWhere, isNull(coders.userId), isNotNull(coders.email));
  const found = await db.select({ coder: coders.coder, email: coders.email }).from(coders).where(unlinked);
  const logins = await usersForEmails(db, [...new Set(found.map((c) => lower(c.email!)))]);
  const emails = sql.param([...logins.keys()]);
  const ids = sql.param([...logins.values()]);
  await db.execute(
    sql`UPDATE ${coders} SET "user_id" = l.id FROM (SELECT unnest(${emails}::text[]) AS email, unnest(${ids}::int[]) AS id) l
        WHERE ${unlinked} AND lower(${coders.email}) = l.email`,
  );
}

/** 400 for a crowd: its coders come by the link, and the researchers add none. */
async function refuseCrowd(db: Db, studyId: number): Promise<void> {
  if ((await whoCodes(db, studyId)).kind === "crowd")
    throw new HttpError(400, "A crowd's coders come by the study's link: only a team has coders you add");
}

const present = (values: (string | null)[]) => values.filter((v): v is string => v !== null);

/**
 * 409 `coder_exists` for a name, email address or participant id another
 * coder has already. Its message names them: the route shows it only to who
 * may see coders' details (it tells who is a coder).
 */
export class TakenByOtherCoders extends HttpError {
  constructor(message: string) {
    super(409, message, "coder_exists");
  }
}

const listing = (what: string, found: string[]) => `${capitalised(what)}: ${listedCoders(found)}`;

function refuseDuplicates(what: string, found: string[]): void {
  if (found.length > 0) throw new HttpError(409, listing(what, found), "coder_exists");
}

function refuseTakenByOthers(what: string, found: string[]): void {
  if (found.length > 0) throw new TakenByOtherCoders(listing(what, found));
}

const capitalised = (text: string) => text[0]!.toUpperCase() + text.slice(1);

/**
 * Changes a coder: the name or email address of one who signs in (a new
 * address names another person: the coder is linked to its login, not
 * confirmed until they sign in, and their claim link stops working;
 * sessions keep the address they signed in with), or any coder's pseudo-ID. 404 for an
 * unknown coder, 400 for the name or address of a coder who joined by the
 * link, 409 for another coder's address or pseudo-ID (ignoring case).
 * Names needn't be unique.
 */
export async function updateCoder(db: Db, studyId: number, coder: string, patch: CoderPatch): Promise<void> {
  await lockCoders(db, studyId);
  const found = await findCoder(db, studyId, coder);
  if (!found) throw new HttpError(404, `No coder '${coder}' in this study`);
  if (!signsIn(found.joinedBy) && (patch.name !== undefined || patch.email !== undefined))
    throw new HttpError(
      400,
      "Only a team's coders have a name and an email address: a coder who came by the link isn't known by one",
    );
  await refuseTaken(db, studyId, coder, "email address", patch.email);
  await refuseTaken(db, studyId, coder, "pseudo-ID", patch.pseudoId);
  const email = patch.email !== undefined && lower(patch.email) !== found.email ? lower(patch.email) : undefined;
  const changes = {
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(email !== undefined ? await newAddress(db, studyId, coder, email) : {}),
    ...(patch.pseudoId !== undefined ? { pseudoId: patch.pseudoId } : {}),
  };
  if (Object.keys(changes).length === 0) return;
  await db
    .update(coders)
    .set(changes)
    .where(and(eq(coders.studyId, studyId), eq(coders.coder, coder)));
  if (email !== undefined) await dropUnusedShadowUsers(db, [found.userId]);
}

/** What a coder's new (lowercase) address changes: their login is that of the address, not confirmed, without a claim link. */
async function newAddress(db: Db, studyId: number, coder: string, email: string) {
  const logins = await loginsFor(db, studyId, [email], coder);
  return { email, userId: logins.get(email)!, emailVerifiedAt: null, claimKeyHash: null, claimExpiresAt: null };
}

const COLUMN = { "email address": coders.email, "pseudo-ID": coders.pseudoId } as const;

/** 409 when another coder of the study has this value already (ignoring case). */
async function refuseTaken(
  db: Db,
  studyId: number,
  coder: string,
  what: keyof typeof COLUMN,
  value: string | null | undefined,
): Promise<void> {
  if (value === undefined || value === null) return;
  const column = COLUMN[what];
  const taken = await db.$count(
    coders,
    and(eq(coders.studyId, studyId), sql`lower(${column}) = ${lower(value)}`, sql`${coders.coder} <> ${coder}`),
  );
  if (taken === 0) return;
  const message = `${value} is another coder's ${what}`;
  // A pseudo-ID is no personal data: whoever sees the coders sees it
  throw what === "pseudo-ID" ? new HttpError(409, message, "coder_exists") : new TakenByOtherCoders(message);
}

/** Refuses ids in the units' `coder_set` that aren't coders of the study who sign in (400, naming them). */
export async function checkCoderSet(db: Db, studyId: number, ids: string[]): Promise<void> {
  const known = (await signInCoders(db, studyId)).map((c) => c.coder);
  const unknown = unknownCoders(ids, known);
  if (unknown.length === 0) return;
  throw new HttpError(
    400,
    `${CODER_SET} names ${unknown.length === 1 ? "a coder who isn't" : "coders who aren't"} among this study's coders who sign in: ${listedCoders(unknown)}. Add them first (Coders, Add coders).`,
    "unknown_coders",
    undefined,
    { coders: unknown },
  );
}

/** The study's coder who signs in with this login, if any. */
export async function coderOfUser(db: Db, studyId: number, userId: number): Promise<StudyCoder | null> {
  const [found] = await db
    .select()
    .from(coders)
    .where(and(eq(coders.studyId, studyId), signsInWhere, eq(coders.userId, userId)));
  return found ?? null;
}

/**
 * Records that a coder signed in as this coder (`email_verified_at`): the
 * first time only. A coder without a name gets the login's (`nameOfLogin`).
 */
export async function confirmCoder(
  db: Db,
  studyId: number,
  coder: string,
  login: { name: string | null },
): Promise<void> {
  const name = nameOfLogin(login.name);
  await db
    .update(coders)
    .set({ emailVerifiedAt: sql`now()`, ...(name ? { name: sql`coalesce(${coders.name}, ${name})` } : {}) })
    .where(and(eq(coders.studyId, studyId), eq(coders.coder, coder), isNull(coders.emailVerifiedAt)));
}

/**
 * Whether the team's self sign-up takes the login (docs/coder-identity.md
 * §5): it is on, and their (verified) address is at its domain and no
 * coder's of the study yet.
 */
export async function signUpTakes(db: Db, studyId: number, login: CoderLogin): Promise<boolean> {
  const [study] = await db
    .select({ selfSignUp: studies.selfSignUp })
    .from(studies)
    .where(and(eq(studies.id, studyId), eq(studies.kind, "team")));
  const domain = study?.selfSignUp?.emailDomain;
  if (!study?.selfSignUp || (domain && !emailAtDomain(login.email, domain))) return false;
  return !(await addressTaken(db, studyId, login.email));
}

/** Whether an address is a coder's of the study (ignoring case). */
export async function addressTaken(db: Db, studyId: number, email: string): Promise<boolean> {
  return (await db.$count(coders, and(eq(coders.studyId, studyId), sql`lower(${coders.email}) = ${lower(email)}`))) > 0;
}

/**
 * The login becomes a coder of the team who joined now (`joined_by:
 * signed_up`), with its address and name: self sign-up, or a researcher
 * of the study joining as a coder. 403 `study_full` past the most coders
 * (`checkNewCoders`). Under `lockCoders`.
 */
export async function signUpCoder(db: Db, studyId: number, login: CoderLogin): Promise<StudyCoder> {
  await checkNewCoders(db, studyId, { added: 1, code: "study_full" });
  const name = nameOfLogin(login.name);
  const email = lower(login.email);
  const joinedAt = new Date();
  const [made] = await insertCoders(db, studyId, [{ joinedBy: "signed_up", email, name, userId: login.id, joinedAt }]);
  return made!;
}

/**
 * The coder of a session about to start by the link: the coder with this
 * participant id (ignoring case), else a new one (with it, or without a
 * participant id when the link has none; 403 `study_full` past the study's
 * limits on coders), with its details from the link (`urlDetails`; a known
 * coder keeps the ones of their first link). `personalIds`: the study's
 * participant ids are personal data, so a new coder's pseudo-ID is random.
 */
export async function linkCoder(
  db: Db,
  studyId: number,
  participantId: string | null,
  { urlDetails = {}, personalIds = false }: { urlDetails?: Record<string, string>; personalIds?: boolean } = {},
): Promise<StudyCoder> {
  if (participantId !== null) {
    const [found] = await db
      .select()
      .from(coders)
      .where(and(eq(coders.studyId, studyId), sql`lower(${coders.participantId}) = ${lower(participantId)}`));
    if (found) return found;
  }
  await lockCoders(db, studyId);
  await checkNewCoders(db, studyId, { added: 1, code: "study_full" });
  const joinedBy = participantId === null ? "public" : "participant_id";
  try {
    const [made] = await insertCoders(db, studyId, [{ joinedBy, participantId, urlDetails }], { personalIds });
    return made!;
  } catch (error) {
    // Made meanwhile, by another session of that participant id: theirs
    const found = participantId !== null && error instanceof HttpError && error.code === "coder_exists";
    if (found) return linkCoder(db, studyId, participantId, { urlDetails, personalIds });
    throw error;
  }
}

/**
 * Removes the coders among these ids who joined by the link and have no
 * session (left): such a coder is there for their sessions, and goes with
 * the last one. Returns the ids removed.
 */
export async function forgetLinkCoders(db: Db, studyId: number, ids: readonly string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const sessions = db
    .select({ one: sql`1` })
    .from(coderSessions)
    .where(and(eq(coderSessions.studyId, coders.studyId), eq(coderSessions.coder, coders.coder)));
  const removed = await db
    .delete(coders)
    .where(
      and(
        eq(coders.studyId, studyId),
        inArray(coders.joinedBy, BY_LINK),
        inArray(coders.coder, [...ids]),
        notExists(sessions),
      ),
    )
    .returning({ coder: coders.coder });
  return removed.map((c) => c.coder);
}

/**
 * Whether a login is a coder of the study who signs in and has a session
 * there. The sessions of coders who joined by the link are never found by a
 * login.
 */
export async function loginHasSession(db: Db, studyId: number, userId: number): Promise<boolean> {
  const found = await db
    .select({ id: coderSessions.id })
    .from(coderSessions)
    .innerJoin(coders, and(eq(coders.studyId, coderSessions.studyId), eq(coders.coder, coderSessions.coder)))
    .where(and(eq(coderSessions.studyId, studyId), signsInWhere, eq(coders.userId, userId)))
    .limit(1);
  return found.length > 0;
}

/**
 * Blocks coders (they can't continue; the units reserved for them are
 * free again), with what they are told (`message`; the default text is
 * stored as null), or lifts their block and clears the message. Unknown ids
 * are passed over.
 */
async function blockCoders(
  db: Db,
  studyId: number,
  ids: readonly string[],
  blocked: boolean,
  message?: string | null,
): Promise<void> {
  if (ids.length === 0) return;
  const chosen = and(eq(coders.studyId, studyId), anyOf(coders.coder, ids));
  if (!blocked) {
    await db.update(coders).set({ blockedAt: null, blockMessage: null }).where(chosen);
    return;
  }
  const blockMessage = message && message !== DEFAULT_BLOCK_MESSAGE ? message : null;
  await db
    .update(coders)
    .set({ blockedAt: sql`COALESCE(${coders.blockedAt}, now())`, blockMessage })
    .where(chosen);
  const theirs = db
    .select({ id: coderSessions.id })
    .from(coderSessions)
    .where(and(eq(coderSessions.studyId, studyId), anyOf(coderSessions.coder, ids)));
  await db.delete(unitLeases).where(and(eq(unitLeases.studyId, studyId), inArray(unitLeases.sessionId, theirs)));
}

/**
 * Blocks coders or lifts their block, and/or sets their own most units
 * (contracts `CodersUpdateSchema`). 404 for an unknown coder.
 */
export async function updateCoders(db: Db, studyId: number, update: CodersUpdate): Promise<void> {
  await lockCoders(db, studyId);
  const ids = [...new Set(update.coders)];
  const found = await db
    .select({ coder: coders.coder, joinedBy: coders.joinedBy })
    .from(coders)
    .where(and(eq(coders.studyId, studyId), anyOf(coders.coder, ids)));
  const unknown = unknownCoders(
    ids,
    found.map((c) => c.coder),
  );
  if (unknown.length > 0) throw new HttpError(404, `No such coders in this study: ${listedCoders(unknown)}`);
  if (update.blocked !== undefined) await blockCoders(db, studyId, ids, update.blocked, update.blockMessage);
  if (update.maxUnits !== undefined)
    await db
      .update(coders)
      .set({ maxUnits: update.maxUnits })
      .where(and(eq(coders.studyId, studyId), anyOf(coders.coder, ids)));
}

/** What the list's query gives per coder; counts are missing where there is nothing to count. */
interface CoderListRow {
  coder: string;
  joinedBy: JoinedBy;
  blockedAt: Date | null;
  blockMessage: string | null;
  joinedAt: Date | null;
  leftAt: Date | null;
  pseudoId: string;
  name: string | null;
  email: string | null;
  emailVerifiedAt: Date | null;
  account: CoderAccount | null;
  participantId: string | null;
  urlDetails: Record<string, string>;
  maxUnits: number | null;
  created: Date;
  live: number | null;
  draft: number | null;
  differs: boolean | null;
  done: number | null;
  remaining: number | null;
  sessions: number | null;
  lastActive: Date | null;
  lastSession: Date | null;
  /** Their latest session's ending, deletion request, start and first completion (null: no session). */
  ended: SessionEnd | null;
  deletionRequest: DeletionRequest | null;
  started: Date | null;
  firstCompleted: Date | null;
  hasSession: boolean;
  /** Their latest session's values. */
  session: Record<string, string> | null;
}

/** A coder of the list, as the database has them: without whether they are coding now (shared/coderEvents.ts). */
export type CoderRow = Omit<CoderResponse, "codingNow">;

/**
 * Which coders `listCoders` gives, and whether with their personal data
 * (`details`): all, or the coders with these `ids`; at most `limit`, after
 * the coder `after`.
 */
export interface CoderListOptions {
  ids?: string[];
  details?: boolean;
  after?: string;
  limit?: number;
}

/**
 * The study's coders in the order they were made (`created`, then id), with
 * their units (contracts `CoderResponse`), as `only` chooses them. Names,
 * email addresses and participant ids only with `details`. Their units and
 * sessions are counted for the coders chosen only.
 */
export async function listCoders(db: Db, studyId: number, only: CoderListOptions = {}): Promise<CoderRow[]> {
  const members = (live: boolean) => sql`
    SELECT s.name AS coder, m.unit_id FROM unit_sets s JOIN unit_set_members m ON m.set_id = s.id
    WHERE s.study_id = ${studyId} AND s.live = ${live} AND s.grp = ${CODER_SET}
      AND s.name IN (SELECT coder FROM chosen)`;
  const found = await rows<CoderListRow>(
    db,
    sql`
    WITH chosen AS (${chosenCoders(studyId, only)}),
    live AS (${members(true)}), draft AS (${members(false)}),
    coded AS (
      SELECT DISTINCT s.coder, a.unit_id FROM annotation_values a JOIN coder_sessions s ON s.id = a.session_id
      WHERE a.study_id = ${studyId} AND a.unit_id IS NOT NULL AND a.retired_at IS NULL
        AND s.study_id = ${studyId} AND s.coder IN (SELECT coder FROM chosen)
    ),
    assigned AS (
      SELECT coalesce(l.coder, d.coder) AS coder, count(l.unit_id)::int AS live, count(d.unit_id)::int AS draft,
        bool_or(l.unit_id IS NULL OR d.unit_id IS NULL) AS differs
      FROM live l FULL JOIN draft d ON d.coder = l.coder AND d.unit_id = l.unit_id
      GROUP BY 1
    ),
    remaining AS (
      SELECT l.coder, count(*)::int AS n FROM live l
      LEFT JOIN coded k ON k.coder = l.coder AND k.unit_id = l.unit_id
      WHERE k.unit_id IS NULL GROUP BY l.coder
    ),
    done AS (SELECT coder, count(*)::int AS n FROM coded k WHERE ${unitDeployed(sql.raw("k.unit_id"))} GROUP BY coder),
    started AS (
      SELECT coder, count(*)::int AS n FROM coder_sessions
      WHERE study_id = ${studyId} AND coder IN (SELECT coder FROM chosen) GROUP BY coder
    ),
    active AS (
      SELECT s.coder, max(a.updated) AS at FROM annotation_values a JOIN coder_sessions s ON s.id = a.session_id
      WHERE a.study_id = ${studyId} AND a.retired_at IS NULL AND NOT a.assigned
        AND s.study_id = ${studyId} AND s.coder IN (SELECT coder FROM chosen)
      GROUP BY s.coder
    ),
    latest AS (
      SELECT DISTINCT ON (coder) coder, ended, deletion_request, created, first_completed, session FROM coder_sessions
      WHERE study_id = ${studyId} AND coder IN (SELECT coder FROM chosen) ORDER BY coder, id DESC
    )
    SELECT c.coder, c.joined_by AS "joinedBy", c.blocked_at AS "blockedAt", c.block_message AS "blockMessage",
      c.joined_at AS "joinedAt", c.left_at AS "leftAt", c.pseudo_id AS "pseudoId", c.name, c.email, c.email_verified_at AS "emailVerifiedAt",
      CASE WHEN ${anyOf(sql`c.joined_by`, SIGNS_IN)} THEN
        CASE WHEN u.registered_at IS NOT NULL THEN 'registered' WHEN u.id IS NOT NULL THEN 'address' ELSE 'none' END
      END AS account,
      c.participant_id AS "participantId", c.url_details AS "urlDetails", c.max_units AS "maxUnits", c.created,
      a.live, a.draft, a.differs, d.n AS done, r.n AS remaining, s.n AS sessions, v.at AS "lastActive",
      greatest(v.at, l.created) AS "lastSession",
      l.ended, l.deletion_request AS "deletionRequest", l.created AS "started",
      l.first_completed AS "firstCompleted", l.coder IS NOT NULL AS "hasSession", l.session
    FROM coders c
    LEFT JOIN users u ON u.id = c.user_id
    LEFT JOIN assigned a ON a.coder = c.coder
    LEFT JOIN remaining r ON r.coder = c.coder
    LEFT JOIN done d ON d.coder = c.coder
    LEFT JOIN started s ON s.coder = c.coder
    LEFT JOIN active v ON v.coder = c.coder
    LEFT JOIN latest l ON l.coder = c.coder
    WHERE c.study_id = ${studyId} AND c.coder IN (SELECT coder FROM chosen)
    ORDER BY c.created, c.coder`,
  );
  const rules = await accessRules(db, studyId);
  const shown = only.details ? null : await openUrlDetails(db, studyId);
  return found.map((c) => toCoderResponse(c, rules, shown));
}

/** The ids of the coders `listCoders` gives, in its order. */
function chosenCoders(studyId: number, only: CoderListOptions): SQL {
  return sql`
    SELECT c.coder FROM coders c
    WHERE c.study_id = ${studyId}
      ${only.ids ? sql`AND ${anyOf(sql`c.coder`, only.ids)}` : sql``}
      ${only.after !== undefined ? sql`AND (c.created, c.coder) > (${coderAt(studyId, only.after)})` : sql``}
    ORDER BY c.created, c.coder
    ${only.limit !== undefined ? sql`LIMIT ${only.limit}` : sql``}`;
}

/** Where a coder is in the list's order. */
const coderAt = (studyId: number, coder: string) =>
  sql`SELECT created, coder FROM coders WHERE study_id = ${studyId} AND coder = ${coder}`;

/**
 * The names of the URL parameters that are coder details and not personal
 * data, in the deployed design: whoever sees the coders sees those. A
 * detail the deployed design doesn't have (any more) counts as personal.
 */
export async function openUrlDetails(db: Db, studyId: number): Promise<Set<string>> {
  const items = (await deployedDesignItems(db, studyId)) ?? [];
  return new Set(coderDetailParams(items).flatMap((p) => (p.coderDetail?.personalData ? [] : [p.name])));
}

/** A coder's details from the link that `shown` names (null: all, with coders' personal data). */
export function shownUrlDetails(details: Record<string, string>, shown: ReadonlySet<string> | null) {
  return shown ? Object.fromEntries(Object.entries(details).filter(([name]) => shown.has(name))) : details;
}

/**
 * A coder of the list: only coders who sign in have units of their own;
 * personal data only with `details` (`shown`: null; else the details from
 * the link that aren't personal data, `openUrlDetails`).
 */
function toCoderResponse(c: CoderListRow, rules: AccessRules, shown: ReadonlySet<string> | null): CoderRow {
  const details = shown === null;
  const withSet = signsIn(c.joinedBy);
  const verifiedAt = c.emailVerifiedAt ? new Date(c.emailVerifiedAt) : null;
  return {
    coder: c.coder,
    joinedBy: c.joinedBy,
    blockedAt: c.blockedAt ? new Date(c.blockedAt) : null,
    blockMessage: c.blockMessage,
    access: accessOf(rules, c.blockedAt !== null, c.hasSession ? { ...c, created: c.started ?? c.created } : null),
    joinedAt: c.joinedAt ? new Date(c.joinedAt) : null,
    leftAt: c.leftAt ? new Date(c.leftAt) : null,
    pseudoId: c.pseudoId,
    ...(details
      ? {
          name: c.name,
          email: c.email,
          emailVerifiedAt: verifiedAt,
          account: c.account,
          participantId: c.participantId,
        }
      : {}),
    created: new Date(c.created),
    assigned: withSet ? (c.live ?? 0) : null,
    assignedDraft: withSet ? (c.draft ?? 0) : null,
    draftDiffers: withSet && (c.differs ?? false),
    done: c.done ?? 0,
    remaining: withSet ? (c.remaining ?? 0) : null,
    maxUnits: c.maxUnits,
    sessions: c.sessions ?? 0,
    groups: coderGroups(c.session ?? {}),
    lastActive: c.lastActive ? new Date(c.lastActive) : null,
    lastSession: c.lastSession ? new Date(c.lastSession) : null,
    urlDetails: shownUrlDetails(c.urlDetails, shown),
  };
}

/**
 * The units in no coder's set (contracts `UnassignedUnits`): units that
 * are in no set of `coder_set` and aren't test units, among the deployed
 * units with the deployed sets (null before the first deploy), and among the
 * draft's with the draft's.
 */
export async function unassignedUnits(db: Db, studyId: number): Promise<UnassignedUnits> {
  const placed = (live: boolean, unit: string) => sql`
    EXISTS (SELECT 1 FROM unit_set_members m JOIN unit_sets s ON s.id = m.set_id
      WHERE m.unit_id = ${sql.raw(unit)} AND s.live = ${live} AND s.grp IN (${CODER_SET}, ${TEST_SET}))`;
  const counted = await row<{ live: number; draft: number }>(
    db,
    sql`SELECT
      (SELECT count(DISTINCT v.unit_id)::int FROM unit_versions v
        WHERE v.study_id = ${studyId} AND v.to_deploy IS NULL AND NOT ${placed(true, "v.unit_id")}) AS live,
      (SELECT count(*)::int FROM units u
        WHERE u.study_id = ${studyId} AND u.in_draft AND NOT ${placed(false, "u.id")}) AS draft`,
  );
  const deployed = (await db.$count(deployments, eq(deployments.studyId, studyId))) > 0;
  return { live: deployed ? counted!.live : null, draft: counted!.draft };
}

/**
 * Who a session's coder is, for their own session (`$session`): the name
 * of a coder who signs in, the participant id from the link, and the
 * pseudo-ID.
 */
export async function coderIdentity(
  db: Db,
  studyId: number,
  coder: string,
): Promise<{ name: string | null; participantId: string | null; pseudoId: string } | undefined> {
  const found = await findCoder(db, studyId, coder);
  return found && { name: found.name, participantId: found.participantId, pseudoId: found.pseudoId };
}
