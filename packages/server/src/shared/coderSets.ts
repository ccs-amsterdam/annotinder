import { CODER_SET, type CoderSet } from "@annotinder/contracts";
import { and, eq, sql } from "drizzle-orm";
import { row, rows, type Db } from "../db/index.js";
import { lockUnits } from "../db/locks.js";
import { coderSetOwners, coders } from "../db/schema/index.js";
import { HttpError } from "./http.js";

// Who has which set of `coder_set` (docs/plans/coders-and-distribution.md
// §4.5): `coder_set_owners`, by the set's name, live (the sets themselves
// have a draft and a deployed copy). A coder codes their sets in the order
// they got them. Once the coder got a unit of a set it stays theirs; what
// they haven't got yet can move to a new set (`splitCoderSet`).

/** Expert coder id -> their sets, in the order they code them (the deployment spec's `coderSets`). */
export async function coderSetsByCoder(db: Db, studyId: number): Promise<Record<string, string[]>> {
  const owned = await db
    .select({ coder: coderSetOwners.coder, name: coderSetOwners.setName })
    .from(coderSetOwners)
    .where(eq(coderSetOwners.studyId, studyId))
    .orderBy(coderSetOwners.coder, coderSetOwners.position, coderSetOwners.setName);
  const out: Record<string, string[]> = {};
  for (const { coder, name } of owned) (out[coder] ??= []).push(name);
  return out;
}

/** The units of one set, or of every set (`name` undefined), with whose they are. */
const members = (studyId: number, live: boolean, name?: string) => sql`
  SELECT s.name, m.unit_id, m.position FROM unit_sets s JOIN unit_set_members m ON m.set_id = s.id
  WHERE s.study_id = ${studyId} AND s.live = ${live} AND s.grp = ${CODER_SET}
    ${name !== undefined ? sql`AND s.name = ${name}` : sql``}`;

/** Per set (deployed units), the units its coder got (`unit_serves`) or answered. */
const reached = (studyId: number, name?: string) => sql`
  SELECT DISTINCT l.name, l.unit_id FROM (${members(studyId, true, name)}) l
  JOIN coder_set_owners o ON o.study_id = ${studyId} AND o.set_name = l.name
  JOIN coder_sessions cs ON cs.study_id = ${studyId} AND cs.coder = o.coder
  WHERE EXISTS (SELECT 1 FROM unit_serves us WHERE us.session_id = cs.id AND us.unit_id = l.unit_id)
    OR EXISTS (SELECT 1 FROM annotation_values a WHERE a.session_id = cs.id AND a.unit_id = l.unit_id
      AND a.retired_at IS NULL)`;

/** Per set (deployed units), the units its coder answered. */
const answered = (studyId: number) => sql`
  SELECT l.name, count(DISTINCT l.unit_id)::int AS n FROM (${members(studyId, true)}) l
  JOIN coder_set_owners o ON o.study_id = ${studyId} AND o.set_name = l.name
  JOIN coder_sessions cs ON cs.study_id = ${studyId} AND cs.coder = o.coder
  JOIN annotation_values a ON a.session_id = cs.id AND a.unit_id = l.unit_id AND a.retired_at IS NULL
  GROUP BY l.name`;

/** The sets of `coder_set` (the draft's and the deployed ones) with their coders, by name. */
export async function listCoderSets(db: Db, studyId: number, only?: string): Promise<CoderSet[]> {
  return rows<CoderSet>(
    db,
    sql`
    WITH sizes AS (
      SELECT s.name, s.live, count(m.unit_id)::int AS n FROM unit_sets s
      LEFT JOIN unit_set_members m ON m.set_id = s.id
      WHERE s.study_id = ${studyId} AND s.grp = ${CODER_SET}
        ${only !== undefined ? sql`AND s.name = ${only}` : sql``}
      GROUP BY s.name, s.live
    ),
    names AS (SELECT DISTINCT name FROM sizes),
    started AS (SELECT DISTINCT name FROM (${reached(studyId, only)}) r),
    done AS (${answered(studyId)})
    SELECT n.name, lv.n AS units, dr.n AS "draftUnits", o.coder, st.name IS NOT NULL AS started,
      coalesce(d.n, 0) AS done
    FROM names n
    LEFT JOIN sizes lv ON lv.name = n.name AND lv.live
    LEFT JOIN sizes dr ON dr.name = n.name AND NOT dr.live
    LEFT JOIN coder_set_owners o ON o.study_id = ${studyId} AND o.set_name = n.name
    LEFT JOIN started st ON st.name = n.name
    LEFT JOIN done d ON d.name = n.name
    ORDER BY n.name`,
  );
}

/** One set of `coder_set` (404 if neither the draft nor the deployed units have it). */
async function coderSet(db: Db, studyId: number, name: string): Promise<CoderSet> {
  const [found] = await listCoderSets(db, studyId, name);
  if (!found) throw new HttpError(404, `No coder set '${name}'`, "not_found");
  return found;
}

/** Inserts an owner row: the set comes after the coder's other sets. */
export async function addOwner(db: Db, studyId: number, name: string, coder: string): Promise<void> {
  await db.execute(sql`
    INSERT INTO coder_set_owners (study_id, set_name, coder, position)
    SELECT ${studyId}, ${name}, ${coder}, coalesce(max(position) + 1, 0) FROM coder_set_owners
    WHERE study_id = ${studyId} AND coder = ${coder}`);
}

/**
 * Gives a set to an expert coder (after their other sets), or takes it back
 * (`coder` null). Refused once its coder got one of its units (409
 * `set_started`). Returns the set. The caller bumps the deployment's
 * revision: coders get the change right away.
 */
export async function assignCoderSet(db: Db, studyId: number, name: string, coder: string | null): Promise<CoderSet> {
  await lockUnits(db, studyId, "write");
  const set = await coderSet(db, studyId, name);
  if (set.coder === coder) return set;
  if (set.started) throw new HttpError(409, `${name}: its coder has started on it, so it stays theirs`, "set_started");
  if (coder !== null) {
    const expert = await db.$count(
      coders,
      and(eq(coders.studyId, studyId), eq(coders.coder, coder), eq(coders.kind, "expert")),
    );
    if (expert === 0) throw new HttpError(400, `${coder} is not an expert coder of this study`, "unknown_coders");
  }
  await db.delete(coderSetOwners).where(and(eq(coderSetOwners.studyId, studyId), eq(coderSetOwners.setName, name)));
  if (coder !== null) await addOwner(db, studyId, name, coder);
  return coderSet(db, studyId, name);
}

/**
 * Gives the sets named after an expert coder (their name or email address,
 * ignoring case, or their id) to that coder, if nobody has them yet: a CSV's
 * `coder_set` that names coders. Returns whether it gave any.
 */
export async function assignSetsByName(db: Db, studyId: number, names: readonly string[]): Promise<boolean> {
  if (names.length === 0) return false;
  const matched = await rows<{ name: string; coder: string }>(
    db,
    sql`
    SELECT DISTINCT ON (n.name) n.name, c.coder
    FROM unnest(${sql.param([...names])}::text[]) AS n(name)
    JOIN coders c ON c.study_id = ${studyId} AND c.kind = 'expert'
      AND (lower(c.name) = lower(n.name) OR lower(c.email) = lower(n.name) OR c.coder = n.name)
    WHERE NOT EXISTS (SELECT 1 FROM coder_set_owners o WHERE o.study_id = ${studyId} AND o.set_name = n.name)
    ORDER BY n.name, c.coder`,
  );
  for (const { name, coder } of matched) await addOwner(db, studyId, name, coder);
  return matched.length > 0;
}

/** Forgets the owners of sets neither the draft nor the deployed units have anymore. */
export async function dropRemovedSets(db: Db, studyId: number): Promise<void> {
  await db.execute(sql`
    DELETE FROM coder_set_owners o WHERE o.study_id = ${studyId} AND NOT EXISTS (
      SELECT 1 FROM unit_sets s WHERE s.study_id = ${studyId} AND s.grp = ${CODER_SET} AND s.name = o.set_name)`);
}

/** A name for a new part of a set: `<name>-2`, `-3`, ..., the first free one in the draft and the deployed sets. */
async function freeName(db: Db, studyId: number, name: string): Promise<string> {
  const taken = new Set(
    (
      await rows<{ name: string }>(
        db,
        sql`SELECT DISTINCT name FROM unit_sets WHERE study_id = ${studyId} AND grp = ${CODER_SET}`,
      )
    ).map((r) => r.name),
  );
  for (let i = 2; ; i++) if (!taken.has(`${name}-${i}`)) return `${name}-${i}`;
}

/**
 * Moves the units of a set its coder hasn't got or answered yet into a new
 * set without a coder, in the draft and the deployed sets alike (keeping
 * their order). 409 `nothing_to_split` when the coder hasn't started on it
 * (give the whole set instead) or has got all of it. Returns the new set.
 * The caller bumps the deployment's revision.
 */
export async function splitCoderSet(db: Db, studyId: number, name: string): Promise<CoderSet> {
  await lockUnits(db, studyId, "write");
  const set = await coderSet(db, studyId, name);
  if (!set.started)
    throw new HttpError(409, `${name}: its coder hasn't started on it: give the whole set instead`, "nothing_to_split");
  const kept = (await rows<{ unit_id: number }>(db, sql`SELECT unit_id FROM (${reached(studyId, name)}) r`)).map((r) =>
    Number(r.unit_id),
  );
  const target = await freeName(db, studyId, name);
  let moved = 0;
  for (const live of [true, false]) moved += await moveUnits(db, studyId, live, name, target, kept);
  if (moved === 0) throw new HttpError(409, `${name}: its coder got all of its units`, "nothing_to_split");
  return coderSet(db, studyId, target);
}

/** Moves a set's units, except `kept`, into a new set (in the draft or deployed sets); returns how many. */
async function moveUnits(
  db: Db,
  studyId: number,
  live: boolean,
  from: string,
  to: string,
  kept: number[],
): Promise<number> {
  const source = await row<{ id: number }>(
    db,
    sql`SELECT id FROM unit_sets WHERE study_id = ${studyId} AND live = ${live} AND grp = ${CODER_SET} AND name = ${from}`,
  );
  if (!source) return 0;
  const left = await rows<{ unit_id: number }>(
    db,
    sql`SELECT unit_id FROM unit_set_members WHERE set_id = ${source.id}
      AND NOT (unit_id = ANY(${sql.param(kept)}::bigint[]))`,
  );
  if (left.length === 0) return 0;
  const created = await row<{ id: number }>(
    db,
    sql`INSERT INTO unit_sets (study_id, live, grp, name) VALUES (${studyId}, ${live}, ${CODER_SET}, ${to}) RETURNING id`,
  );
  await db.execute(sql`
    WITH gone AS (
      DELETE FROM unit_set_members WHERE set_id = ${source.id} AND NOT (unit_id = ANY(${sql.param(kept)}::bigint[]))
      RETURNING unit_id, position
    )
    INSERT INTO unit_set_members (set_id, unit_id, position) SELECT ${created!.id}, unit_id, position FROM gone`);
  return left.length;
}
