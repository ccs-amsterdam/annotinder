import {
  CODER_SET,
  TEST_SET,
  duplicateCoders,
  listedCoders,
  unknownCoders,
  type CoderKind,
  type CoderPatch,
  type CoderResponse,
  type CodersCreate,
  type UnassignedUnits,
} from "@annotinder/contracts";
import { and, asc, eq, inArray, isNull, notExists, or, sql, type SQL } from "drizzle-orm";
import { row, rows, type Db } from "../db/index.js";
import { advisoryLock } from "../db/locks.js";
import { anyOf } from "../db/sql.js";
import { coderSessions, coders, deployments } from "../db/schema/index.js";
import { HttpError } from "./http.js";
import { randomCoderIds, randomPseudonym } from "./pseudonyms.js";

// The study's coders (`coders`, docs/coder-identity.md §2): expert coders are
// made by the researchers, here; a crowd's coders when a session starts
// (`crowdCoder`). A coder is known by a random id that never changes; their
// name, email address and participant id are personal data, and can
// change (not the participant id).

/** A row of `coders`. */
export type StudyCoder = typeof coders.$inferSelect;

/** What a new coder has besides its id and pseudonym. */
type NewCoder = Pick<StudyCoder, "kind"> & Partial<Pick<StudyCoder, "name" | "email" | "participantId">>;

const lower = (text: string) => text.toLowerCase();

/** The study's coder with this id. */
export async function findCoder(db: Db, studyId: number, coder: string): Promise<StudyCoder | undefined> {
  const [found] = await db
    .select()
    .from(coders)
    .where(and(eq(coders.studyId, studyId), eq(coders.coder, coder)));
  return found;
}

/** The study's expert coders, with their names and email addresses, in the order they were made. */
export function expertCoders(
  db: Db,
  studyId: number,
): Promise<{ coder: string; name: string; email: string | null }[]> {
  return db
    .select({ coder: coders.coder, name: sql<string>`${coders.name}`, email: coders.email })
    .from(coders)
    .where(and(eq(coders.studyId, studyId), eq(coders.kind, "expert")))
    .orderBy(asc(coders.created), asc(coders.coder));
}

/** One at a time per study: creating coders and changing their names or addresses check what is there, then write. */
const lockCoders = (db: Db, studyId: number) => advisoryLock(db, `coders:${studyId}`);

/** How often a coder whose id or pseudonym was taken is tried again with new ones. */
const INSERT_TRIES = 8;

/**
 * Inserts coders, each with a new random id and pseudonym (distinct within
 * the batch), in the order given: their `created` follows it (lists show
 * coders so). A row that doesn't go in because its id or pseudonym was
 * taken (the unique indexes say so) is tried again with new ones; one
 * whose name, email address or participant id is another coder's already
 * (ignoring case) refuses the whole batch: 409 `coder_exists`. Returns the
 * rows in the order given.
 */
export async function insertCoders(db: Db, studyId: number, wanted: NewCoder[]): Promise<StudyCoder[]> {
  const made = new Map<number, StudyCoder>();
  let left = wanted.map((_, i) => i);
  // One time for the batch, a microsecond apart in the order given (also for rows tried again)
  const at = (await row<{ now: string }>(db, sql`SELECT now()::text AS now`))!.now;
  for (let tried = 0; tried < INSERT_TRIES && left.length > 0; tried++) {
    const ids = randomCoderIds(left.length);
    const pseudonyms = distinctPseudonyms(left.length, tried);
    const values = left.map((i, n) => ({
      ...wanted[i]!,
      studyId,
      coder: ids[n]!,
      pseudonym: pseudonyms[n]!,
      created: sql`${at}::timestamptz + ${i}::int * interval '1 microsecond'`,
    }));
    // Any unique index: the id and pseudonym are tried again; a name, address or participant id is refused below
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

/** `n` random pseudonyms, none twice; `taken`: how often these coders' pseudonyms were taken (`randomPseudonym`). */
function distinctPseudonyms(n: number, taken: number): string[] {
  const drawn = new Set<string>();
  while (drawn.size < n) drawn.add(randomPseudonym(taken));
  return [...drawn];
}

/** 409 `coder_exists` when a new coder's name, email address or participant id is another coder's (ignoring case). */
async function refuseTakenDetails(db: Db, studyId: number, rows: NewCoder[]): Promise<void> {
  const given = rows.flatMap((r) => [r.name, r.email, r.participantId]).filter((v): v is string => !!v);
  if (given.length === 0) return;
  const keys = given.map(lower);
  const found = await db
    .select({ name: coders.name, email: coders.email, participantId: coders.participantId })
    .from(coders)
    .where(
      and(
        eq(coders.studyId, studyId),
        or(
          anyOf(sql`lower(${coders.name})`, keys),
          anyOf(sql`lower(${coders.email})`, keys),
          anyOf(sql`lower(${coders.participantId})`, keys),
        ),
      ),
    );
  const theirs = new Set(
    found.flatMap((c) => [c.name, c.email, c.participantId]).flatMap((v) => (v ? [lower(v)] : [])),
  );
  refuseTakenByOthers("names, email addresses or participant ids of other coders already", [
    ...new Set(given.filter((v) => theirs.has(lower(v)))),
  ]);
}

/**
 * Creates expert coders by name. Refused as a whole when a name or an email
 * address is given twice or is another coder's already (ignoring case):
 * 409, naming them. Returns the new coders' ids, in the order given.
 */
export async function createCoders(db: Db, studyId: number, body: CodersCreate): Promise<string[]> {
  await lockCoders(db, studyId);
  const existing = await db
    .select({ name: coders.name, email: coders.email })
    .from(coders)
    .where(eq(coders.studyId, studyId));
  const names = body.coders.map((c) => c.name);
  const emails = body.coders.flatMap((c) => (c.email ? [c.email] : []));
  refuseDuplicates("names given twice", duplicateCoders(names));
  refuseTakenByOthers("names of other coders already", duplicateCoders(names, present(existing.map((c) => c.name))));
  refuseDuplicates("email addresses given twice", duplicateCoders(emails));
  refuseTakenByOthers(
    "email addresses of other coders already",
    duplicateCoders(emails, present(existing.map((c) => c.email))),
  );
  const created = await insertCoders(
    db,
    studyId,
    body.coders.map((c) => ({ kind: "expert" as const, name: c.name, email: c.email ? lower(c.email) : null })),
  );
  return created.map((c) => c.coder);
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
 * Changes a coder: an expert coder's name or email address (what they sign
 * in with from now on, not confirmed until they do; sessions keep the
 * address they signed in with), or any coder's pseudonym. 404 for an
 * unknown coder, 400 for a crowd's coder's name or address, 409 for another
 * coder's name, address or pseudonym (ignoring case).
 */
export async function updateCoder(db: Db, studyId: number, coder: string, patch: CoderPatch): Promise<void> {
  await lockCoders(db, studyId);
  const found = await findCoder(db, studyId, coder);
  if (!found) throw new HttpError(404, `No coder '${coder}' in this study`);
  if (found.kind !== "expert" && (patch.name !== undefined || patch.email !== undefined))
    throw new HttpError(
      400,
      "Only expert coders have a name and an email address: a crowd's coders aren't known by one",
    );
  await refuseTaken(db, studyId, coder, "name", patch.name);
  await refuseTaken(db, studyId, coder, "email address", patch.email);
  await refuseTaken(db, studyId, coder, "pseudonym", patch.pseudonym);
  await db
    .update(coders)
    .set({
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.email !== undefined ? newEmail(found, patch.email) : {}),
      ...(patch.pseudonym !== undefined ? { pseudonym: patch.pseudonym } : {}),
    })
    .where(and(eq(coders.studyId, studyId), eq(coders.coder, coder)));
}

/** A coder's new email address (in lower case); a changed or cleared one isn't confirmed (`email_verified_at`). */
function newEmail(found: StudyCoder, given: string | null): { email: string | null; emailVerifiedAt?: null } {
  const email = given === null ? null : lower(given);
  return email === found.email ? { email } : { email, emailVerifiedAt: null };
}

const COLUMN = { name: coders.name, "email address": coders.email, pseudonym: coders.pseudonym } as const;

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
  // A pseudonym is no personal data: whoever sees the coders sees it
  throw what === "pseudonym" ? new HttpError(409, message, "coder_exists") : new TakenByOtherCoders(message);
}

/** Refuses ids in the units' `coder_set` that aren't expert coders of the study (400, naming them). */
export async function checkCoderSet(db: Db, studyId: number, ids: string[]): Promise<void> {
  const experts = (await expertCoders(db, studyId)).map((c) => c.coder);
  const unknown = unknownCoders(ids, experts);
  if (unknown.length === 0) return;
  throw new HttpError(
    400,
    `${CODER_SET} names ${unknown.length === 1 ? "a coder who isn't" : "coders who aren't"} an expert coder of this study: ${listedCoders(unknown)}. Add them first (Coders, Add coders).`,
    "unknown_coders",
  );
}

/** The expert coder who signs in with this address, if any. */
export async function coderOfEmail(db: Db, studyId: number, email: string): Promise<string | null> {
  const [found] = await db
    .select({ coder: coders.coder })
    .from(coders)
    .where(and(eq(coders.studyId, studyId), eq(coders.kind, "expert"), sql`lower(${coders.email}) = ${lower(email)}`));
  return found?.coder ?? null;
}

/**
 * Records that an expert coder signed in with their address where the
 * study requires sign-in (`email_verified_at`): the first time only, and only
 * while it is still their address.
 */
export async function confirmCoderEmail(db: Db, studyId: number, coder: string, email: string): Promise<void> {
  await db
    .update(coders)
    .set({ emailVerifiedAt: sql`now()` })
    .where(
      and(
        eq(coders.studyId, studyId),
        eq(coders.coder, coder),
        sql`lower(${coders.email}) = ${lower(email)}`,
        isNull(coders.emailVerifiedAt),
      ),
    );
}

/** The expert coder with this name (ignoring case), if any: a pick-your-name link's. */
export async function coderOfName(db: Db, studyId: number, name: string): Promise<string | null> {
  const [found] = await db
    .select({ coder: coders.coder })
    .from(coders)
    .where(and(eq(coders.studyId, studyId), eq(coders.kind, "expert"), sql`lower(${coders.name}) = ${lower(name)}`));
  return found?.coder ?? null;
}

/**
 * A crowd's coder for a session about to start: the coder with this
 * participant id (ignoring case), else a new one (with it, or without a
 * participant id when the link has none). Returns the coder's id.
 */
export async function crowdCoder(db: Db, studyId: number, participantId: string | null): Promise<string> {
  if (participantId !== null) {
    const [found] = await db
      .select({ coder: coders.coder })
      .from(coders)
      .where(and(eq(coders.studyId, studyId), sql`lower(${coders.participantId}) = ${lower(participantId)}`));
    if (found) return found.coder;
  }
  try {
    const [made] = await insertCoders(db, studyId, [{ kind: "crowd", participantId }]);
    return made!.coder;
  } catch (error) {
    // Made meanwhile, by another session of that participant id: theirs
    const found = participantId !== null && error instanceof HttpError && error.code === "coder_exists";
    if (found) return crowdCoder(db, studyId, participantId);
    throw error;
  }
}

/**
 * Removes the crowd's coders among these ids who have no session (left):
 * a crowd's coder is there for their sessions, and goes with the last one.
 * Returns the ids removed.
 */
export async function forgetCrowdCoders(db: Db, studyId: number, ids: readonly string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const sessions = db
    .select({ one: sql`1` })
    .from(coderSessions)
    .where(and(eq(coderSessions.studyId, coders.studyId), eq(coderSessions.coder, coders.coder)));
  const removed = await db
    .delete(coders)
    .where(
      and(eq(coders.studyId, studyId), eq(coders.kind, "crowd"), inArray(coders.coder, [...ids]), notExists(sessions)),
    )
    .returning({ coder: coders.coder });
  return removed.map((c) => c.coder);
}

/**
 * Whether a login's address has an expert coder's session in the study: the
 * address the session started with, or the coder's address now (the
 * researchers changed it since). A crowd's sessions are never found by a login.
 */
export async function loginHasExpertSession(db: Db, studyId: number, email: string): Promise<boolean> {
  const found = await db
    .select({ id: coderSessions.id })
    .from(coderSessions)
    .innerJoin(coders, and(eq(coders.studyId, coderSessions.studyId), eq(coders.coder, coderSessions.coder)))
    .where(
      and(
        eq(coderSessions.studyId, studyId),
        eq(coders.kind, "expert"),
        or(sql`lower(${coderSessions.email}) = ${lower(email)}`, sql`lower(${coders.email}) = ${lower(email)}`),
      ),
    )
    .limit(1);
  return found.length > 0;
}

/** What the list's query gives per coder; counts are missing where there is nothing to count. */
interface CoderListRow {
  coder: string;
  kind: CoderKind;
  pseudonym: string;
  name: string | null;
  email: string | null;
  emailVerifiedAt: Date | null;
  participantId: string | null;
  created: Date;
  live: number | null;
  draft: number | null;
  differs: boolean | null;
  done: number | null;
  remaining: number | null;
  sessions: number | null;
  lastActive: Date | null;
}

/**
 * Which coders `listCoders` gives, and whether with their personal data
 * (`details`): one `kind`, or the coders with these `ids`; at most `limit`,
 * after the coder `after`.
 */
export interface CoderListOptions {
  kind?: CoderKind;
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
export async function listCoders(db: Db, studyId: number, only: CoderListOptions = {}): Promise<CoderResponse[]> {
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
    done AS (SELECT coder, count(*)::int AS n FROM coded GROUP BY coder),
    started AS (
      SELECT coder, count(*)::int AS n FROM coder_sessions
      WHERE study_id = ${studyId} AND coder IN (SELECT coder FROM chosen) GROUP BY coder
    ),
    active AS (
      SELECT s.coder, max(a.updated) AS at FROM annotation_values a JOIN coder_sessions s ON s.id = a.session_id
      WHERE a.study_id = ${studyId} AND a.retired_at IS NULL AND NOT a.assigned
        AND s.study_id = ${studyId} AND s.coder IN (SELECT coder FROM chosen)
      GROUP BY s.coder
    )
    SELECT c.coder, c.kind, c.pseudonym, c.name, c.email, c.email_verified_at AS "emailVerifiedAt",
      c.participant_id AS "participantId", c.created,
      a.live, a.draft, a.differs, d.n AS done, r.n AS remaining, s.n AS sessions, v.at AS "lastActive"
    FROM coders c
    LEFT JOIN assigned a ON a.coder = c.coder
    LEFT JOIN remaining r ON r.coder = c.coder
    LEFT JOIN done d ON d.coder = c.coder
    LEFT JOIN started s ON s.coder = c.coder
    LEFT JOIN active v ON v.coder = c.coder
    WHERE c.study_id = ${studyId} AND c.coder IN (SELECT coder FROM chosen)
    ORDER BY c.created, c.coder`,
  );
  return found.map((c) => toCoderResponse(c, only.details ?? false));
}

/** The ids of the coders `listCoders` gives, in its order. */
function chosenCoders(studyId: number, only: CoderListOptions): SQL {
  return sql`
    SELECT c.coder FROM coders c
    WHERE c.study_id = ${studyId}
      ${only.kind ? sql`AND c.kind = ${only.kind}` : sql``}
      ${only.ids ? sql`AND ${anyOf(sql`c.coder`, only.ids)}` : sql``}
      ${only.after !== undefined ? sql`AND (c.created, c.coder) > (${coderAt(studyId, only.after)})` : sql``}
    ORDER BY c.created, c.coder
    ${only.limit !== undefined ? sql`LIMIT ${only.limit}` : sql``}`;
}

/** Where a coder is in the list's order. */
const coderAt = (studyId: number, coder: string) =>
  sql`SELECT created, coder FROM coders WHERE study_id = ${studyId} AND coder = ${coder}`;

/** A coder of the list: only expert coders have units of their own; personal data only with `details`. */
function toCoderResponse(c: CoderListRow, details: boolean): CoderResponse {
  const expert = c.kind === "expert";
  const verifiedAt = c.emailVerifiedAt ? new Date(c.emailVerifiedAt) : null;
  return {
    coder: c.coder,
    kind: c.kind,
    pseudonym: c.pseudonym,
    ...(details ? { name: c.name, email: c.email, emailVerifiedAt: verifiedAt, participantId: c.participantId } : {}),
    created: new Date(c.created),
    assigned: expert ? (c.live ?? 0) : null,
    assignedDraft: expert ? (c.draft ?? 0) : null,
    draftDiffers: expert && (c.differs ?? false),
    done: c.done ?? 0,
    remaining: expert ? (c.remaining ?? 0) : null,
    sessions: c.sessions ?? 0,
    lastActive: c.lastActive ? new Date(c.lastActive) : null,
  };
}

/**
 * The units no expert coder has (contracts `UnassignedUnits`): units that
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

/** The study's coders with these ids (for removing them). */
export function codersById(db: Db, studyId: number, ids: string[]): Promise<StudyCoder[]> {
  return db
    .select()
    .from(coders)
    .where(and(eq(coders.studyId, studyId), inArray(coders.coder, ids)));
}

/**
 * Who a session's coder is, for their own session (`$session`): an expert
 * coder's name, a crowd's participant id, and the pseudonym.
 */
export async function coderIdentity(
  db: Db,
  studyId: number,
  coder: string,
): Promise<{ name: string | null; participantId: string | null; pseudonym: string } | undefined> {
  const found = await findCoder(db, studyId, coder);
  return found && { name: found.name, participantId: found.participantId, pseudonym: found.pseudonym };
}
