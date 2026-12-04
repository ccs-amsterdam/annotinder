import { and, desc, eq, exists, inArray, isNotNull, or, sql, type SQL } from "drizzle-orm";
import { sha256Hex } from "./crypto.js";
import {
  CODER_SET,
  linkKey,
  type CoderDeletion,
  type DeleteCoders,
  type DeleteCodersResponse,
  type DeletionSearchResponse,
  type ParticipantIdsKept,
} from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { HttpError } from "./http.js";
import { forgetCrowdCoders } from "./studyCoders.js";
import { lockUnits } from "../db/locks.js";
import { anyOf } from "../db/sql.js";
import {
  annotationValues as a,
  coderSessions,
  coders,
  links,
  sessionDeletions,
  unitSets,
  units,
} from "../db/schema/index.js";

/**
 * A participant id's hash, as the deletion log and the results download
 * have it: the SHA-256 of the id exactly as stored (the panel's spelling),
 * as hexadecimal.
 */
export const participantIdHash = (participantId: string): string => sha256Hex(participantId);

/**
 * Deletes coders' sessions and everything they answered, for good (a coder
 * withdrew, docs/coder-identity.md §8), selected by session id or coder id
 * within the study. Named by coder id the coder goes too (`removeCoders`).
 * A crowd's coder whose last session is deleted is removed as well:
 * nothing of them stays. Each deleted session is logged
 * (`session_deletions`), with the coder's participant id or its hash as the
 * researcher chose (`participantIds`, required when a coder has one: 400
 * `participant_ids_choice`).
 */
export async function deleteCoders(
  db: Db,
  studyId: number,
  select: DeleteCoders,
  deletedBy: string | null,
): Promise<DeleteCodersResponse> {
  return db.transaction(async (tx) => {
    const named = await namedCoders(tx, studyId, select);
    const sessions = await selectedSessions(tx, studyId, select, named);
    const answers = await deleteSessions(tx, studyId, sessions, deletedBy, select.participantIds);
    await removeCoders(tx, studyId, named);
    const left = await forgetCrowdCoders(tx, studyId, [...new Set(sessions.map((s) => s.coder))]);
    return { sessionIds: sessions.map((s) => s.id), answers, coders: [...named, ...left] };
  });
}

/** The study's coders a deletion names by id. */
async function namedCoders(db: Db, studyId: number, select: DeleteCoders): Promise<string[]> {
  const found = await db
    .select({ coder: coders.coder })
    .from(coders)
    .where(and(eq(coders.studyId, studyId), inArray(coders.coder, select.coders ?? [])));
  return found.map((c) => c.coder);
}

/** A session to delete: its id and its coder. */
interface Selected {
  id: number;
  coder: string;
}

/** The sessions a deletion selects: by id, and every session of the named coders. */
function selectedSessions(db: Db, studyId: number, select: DeleteCoders, named: string[]): Promise<Selected[]> {
  return db
    .select({ id: coderSessions.id, coder: coderSessions.coder })
    .from(coderSessions)
    .where(
      and(
        eq(coderSessions.studyId, studyId),
        or(inArray(coderSessions.id, select.sessionIds ?? []), inArray(coderSessions.coder, named)),
      ),
    );
}

/** What the deletion log keeps of a participant id: the id, or its hash. */
function keptParticipantId(participantId: string | null, kept: ParticipantIdsKept | undefined) {
  if (participantId === null) return { participantId: null, participantIdHash: null };
  if (kept === undefined)
    throw new HttpError(
      400,
      "Say what the deletion log keeps of the coders' participant ids: the ids (keep) or their hash (hash)",
      "participant_ids_choice",
    );
  return kept === "keep"
    ? { participantId, participantIdHash: null }
    : { participantId: null, participantIdHash: participantIdHash(participantId) };
}

/**
 * Deletes sessions (with their coder-level answers, routing and deletion
 * request) and all their answer rows, also retired ones; returns how many
 * answers. Units nobody has answers for any more can be deleted again. Unit
 * versions stay: they hold unit content, not the coder's. Each session is
 * logged with the ids downloaded results use, and its coder's participant
 * id as chosen; never a name or an email address.
 */
async function deleteSessions(
  db: Db,
  studyId: number,
  sessions: Selected[],
  deletedBy: string | null,
  kept: ParticipantIdsKept | undefined,
) {
  const ids = sessions.map((s) => s.id);
  if (ids.length === 0) return 0;
  const theirs = and(eq(coderSessions.studyId, studyId), inArray(coderSessions.id, ids));
  const logged = await db
    .select({
      studyId: coderSessions.studyId,
      sessionId: coderSessions.id,
      coder: coderSessions.coder,
      participantId: coders.participantId,
      requestedAt: coderSessions.deletionRequest,
      answers: sql<number>`(${db
        .select({ n: sql`count(*)::int` })
        .from(a)
        .where(and(eq(a.studyId, coderSessions.studyId), eq(a.sessionId, coderSessions.id)))})`,
    })
    .from(coderSessions)
    .innerJoin(coders, and(eq(coders.studyId, coderSessions.studyId), eq(coders.coder, coderSessions.coder)))
    .where(theirs);
  await db.insert(sessionDeletions).values(
    logged.map(({ participantId, ...c }) => ({
      ...c,
      ...keptParticipantId(participantId, kept),
      requestedAt: c.requestedAt ? new Date(c.requestedAt.at) : null,
      deletedBy,
    })),
  );
  const removed = await db
    .delete(a)
    .where(and(eq(a.studyId, studyId), inArray(a.sessionId, ids)))
    .returning({ unitId: a.unitId });
  await db.delete(coderSessions).where(theirs);
  const touched = [...new Set(removed.flatMap((r) => (r.unitId === null ? [] : [r.unitId])))];
  await db
    .update(units)
    .set({
      coded: exists(
        db
          .select({ one: sql`1` })
          .from(a)
          .where(eq(a.unitId, units.id)),
      ),
    })
    .where(and(eq(units.studyId, studyId), anyOf(units.id, touched)));
  return removed.length;
}

/**
 * Removes coders from the study: their row (with their name and email
 * address), their units in the draft's and the deployed `coder_set` (those
 * units have no coder until the researchers divide them again), and their
 * own link (a link per coder): deleted, since its sessions are gone.
 */
export async function removeCoders(db: Db, studyId: number, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  await lockUnits(db, studyId, "write");
  await db
    .delete(unitSets)
    .where(and(eq(unitSets.studyId, studyId), eq(unitSets.grp, CODER_SET), inArray(unitSets.name, ids)));
  await db.delete(links).where(
    and(
      eq(links.studyId, studyId),
      inArray(
        links.linkKey,
        ids.map((coder) => linkKey({ coder })),
      ),
    ),
  );
  await db.delete(coders).where(and(eq(coders.studyId, studyId), inArray(coders.coder, ids)));
}

/** Deletes later: the request stays, marked postponed, and is no longer brought up. Returns false if there is none. */
export async function postponeDeletion(db: Db, studyId: number, sessionId: number): Promise<boolean> {
  const rows = await db
    .update(coderSessions)
    .set({ deletionRequest: sql`${coderSessions.deletionRequest} || jsonb_build_object('postponedAt', now())` })
    .where(
      and(
        eq(coderSessions.studyId, studyId),
        eq(coderSessions.id, sessionId),
        sql`${coderSessions.deletionRequest} IS NOT NULL`,
      ),
    )
    .returning({ id: coderSessions.id });
  return rows.length > 0;
}

/** Which entries of the deletion log a page has: at most `limit`, after the entry `after`; `kept`: only those that kept a participant id. */
export interface DeletionsPage {
  after?: number;
  limit: number;
  kept?: boolean;
}

/** The study's deletion log, newest first: all of it, or a page. */
export async function listCoderDeletions(db: Db, studyId: number, page?: DeletionsPage): Promise<CoderDeletion[]> {
  const query = db
    .select({
      id: sessionDeletions.id,
      sessionId: sessionDeletions.sessionId,
      coder: sessionDeletions.coder,
      participantId: sessionDeletions.participantId,
      participantIdHash: sessionDeletions.participantIdHash,
      requestedAt: sessionDeletions.requestedAt,
      deletedAt: sessionDeletions.deletedAt,
      deletedBy: sessionDeletions.deletedBy,
      answers: sessionDeletions.answers,
    })
    .from(sessionDeletions)
    .where(
      and(
        eq(sessionDeletions.studyId, studyId),
        deletionsAfter(db, page?.after),
        page?.kept ? isNotNull(sessionDeletions.participantId) : undefined,
      ),
    )
    .orderBy(desc(sessionDeletions.deletedAt), desc(sessionDeletions.id))
    .$dynamic();
  return page ? query.limit(page.limit) : query;
}

/** The log's entries after entry `after` in its order (newest first: by when, then by id). */
function deletionsAfter(db: Db, after: number | undefined): SQL | undefined {
  if (after === undefined) return undefined;
  const d = sessionDeletions;
  const cursor = db.select({ at: d.deletedAt, id: d.id }).from(d).where(eq(d.id, after));
  return sql`(${d.deletedAt}, ${d.id}) < (${cursor})`;
}

/**
 * Which of these participant ids (as the panel has them) the deletion log
 * has: by the id kept (ignoring case) or by its hash (of the id as given);
 * once per id and coder, newest deletion first.
 */
export async function searchDeletions(db: Db, studyId: number, given: string[]): Promise<DeletionSearchResponse> {
  const ids = [...new Set(given)];
  const byHash = new Map(ids.map((id) => [participantIdHash(id), id]));
  const byLower = new Map(ids.map((id) => [id.toLowerCase(), id]));
  const d = sessionDeletions;
  const logged = await db
    .select({ coder: d.coder, participantId: d.participantId, hash: d.participantIdHash, deletedAt: d.deletedAt })
    .from(d)
    .where(
      and(
        eq(d.studyId, studyId),
        or(
          and(isNotNull(d.participantId), anyOf(sql`lower(${d.participantId})`, [...byLower.keys()])),
          anyOf(d.participantIdHash, [...byHash.keys()]),
        ),
      ),
    )
    .orderBy(desc(d.deletedAt), desc(d.id));
  const found = new Map<string, DeletionSearchResponse["found"][number]>();
  for (const l of logged) {
    const participantId = l.hash ? byHash.get(l.hash) : byLower.get(l.participantId!.toLowerCase());
    const key = `${participantId}\u0000${l.coder}`;
    if (participantId !== undefined && !found.has(key))
      found.set(key, { participantId, coder: l.coder, deletedAt: l.deletedAt });
  }
  const seen = new Set([...found.values()].map((f) => f.participantId));
  return { found: [...found.values()], notFound: ids.filter((id) => !seen.has(id)) };
}
