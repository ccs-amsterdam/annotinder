import type { Connection } from "@annotinder/contracts";
import { and, eq, sql, type SQL } from "drizzle-orm";
import { rows, type Db } from "../db/index.js";
import { roleApplies } from "../db/sql.js";
import { connectionNotes, roles, users } from "../db/schema/index.js";
import { HttpError } from "./http.js";

// Connections between users (docs/coder-identity.md §5): made when a team's
// coder joins (with the study's users with a role) and when a user gets a
// role in a study (with its other users with a role and its coders who
// joined). Never removed. Whether one sees the other's name and address
// depends on now: a study they share, or the other's `details_shown`.
// Registered users only, with a role that applies to them (not one the
// safeguards turned off); roles for an email domain or everyone make none.

/**
 * The study roles that count: of a user of their own, that applies to them
 * (as `study_id`, `user_id`; `where` narrows them).
 */
export const userRoles = (where: SQL) => sql`
  SELECT ${roles.studyId} AS study_id, ${roles.userId} AS user_id FROM ${roles}
    JOIN ${users} ON ${users.id} = ${roles.userId}
    WHERE ${roles.studyId} IS NOT NULL AND ${roles.emailDomain} IS NULL AND ${roleApplies(roles, users)} AND ${where}`;

/** The people of a study who connect: its registered users with a role, and its team's coders who joined. */
const studyPeople = (studyId: number) => sql`
  SELECT p.user_id, bool_or(p.researcher) AS researcher FROM (
    SELECT user_id, true AS researcher FROM (${userRoles(sql`${roles.studyId} = ${studyId}`)}) r
    UNION ALL SELECT user_id, false FROM coders
      WHERE study_id = ${studyId} AND joined_at IS NOT NULL AND user_id IS NOT NULL
  ) p JOIN users u ON u.id = p.user_id WHERE u.registered_at IS NOT NULL
  GROUP BY p.user_id`;

/** Makes the study's missing connections: between its users with a role, and between them and its coders who joined. */
export async function connectStudy(db: Db, studyId: number): Promise<void> {
  await db.execute(sql`
    WITH people AS (${studyPeople(studyId)})
    INSERT INTO connections (user_a, user_b)
    SELECT a.user_id, b.user_id FROM people a JOIN people b ON a.user_id < b.user_id AND (a.researcher OR b.researcher)
    ON CONFLICT DO NOTHING`);
}

/** Makes the connections of every study where the user has a role (they just claimed an invitation's roles). */
export async function connectUserStudies(db: Db, userId: number): Promise<void> {
  const studies = await rows<{ studyId: number }>(
    db,
    sql`SELECT DISTINCT study_id AS "studyId" FROM roles WHERE user_id = ${userId} AND study_id IS NOT NULL`,
  );
  for (const { studyId } of studies) await connectStudy(db, studyId);
}

/**
 * Where a user is in studies now: a user role (`researcher`), or a team's
 * coder who joined and hasn't left.
 */
const placesOf = (user: SQL) => sql`
  SELECT study_id, true AS researcher FROM (${userRoles(sql`${roles.userId} = ${user}`)}) r
  UNION ALL SELECT study_id, false FROM coders
    WHERE user_id = ${user} AND joined_at IS NOT NULL AND left_at IS NULL`;

interface ConnectionRow extends Omit<Connection, "name" | "email"> {
  name: string | null;
  email: string;
  visible: boolean;
}

/**
 * The user's connections, those sharing most studies first: the studies
 * they share now (where one has a role and the other has a role or is a
 * coder who joined and hasn't left), whether the other has a role in any
 * study, the user's own tags, and the other's name and address where the
 * user may see them (a shared study, or the other shows them `always`).
 */
export async function connectionsOf(db: Db, userId: number): Promise<Connection[]> {
  const found = await rows<ConnectionRow>(
    db,
    sql`
    WITH others AS (
      SELECT CASE WHEN user_a = ${userId} THEN user_b ELSE user_a END AS id FROM connections
      WHERE user_a = ${userId} OR user_b = ${userId}
    ),
    mine AS (${placesOf(sql`${userId}`)}),
    shared AS (
      SELECT o.id, count(DISTINCT m.study_id)::int AS n FROM others o
      CROSS JOIN LATERAL (${placesOf(sql`o.id`)}) t
      JOIN mine m ON m.study_id = t.study_id AND (m.researcher OR t.researcher)
      GROUP BY o.id
    )
    SELECT u.id AS "userId", u.name, u.email, coalesce(s.n, 0) AS studies,
      coalesce(s.n, 0) > 0 OR u.details_shown = 'always' AS visible,
      EXISTS (SELECT 1 FROM roles r WHERE r.user_id = u.id AND r.study_id IS NOT NULL) AS researcher,
      coalesce(n.tags, '{}') AS tags
    FROM others o JOIN users u ON u.id = o.id
    LEFT JOIN shared s ON s.id = o.id
    LEFT JOIN connection_notes n ON n.user_id = ${userId} AND n.other_id = o.id
    ORDER BY studies DESC, u.id`,
  );
  return found.map(({ visible, name, email, ...c }) => ({
    ...c,
    name: visible ? name : null,
    email: visible ? email : null,
  }));
}

/** Replaces the user's own tags on a connection (404 when the two aren't connected); no tags: the note goes. */
export async function setConnectionTags(db: Db, userId: number, otherId: number, tags: string[]): Promise<string[]> {
  const [a, b] = userId < otherId ? [userId, otherId] : [otherId, userId];
  const connected = await rows(db, sql`SELECT 1 FROM connections WHERE user_a = ${a} AND user_b = ${b}`);
  if (connected.length === 0) throw new HttpError(404, "You aren't connected with this user");
  const unique = [...new Set(tags)];
  const note = and(eq(connectionNotes.userId, userId), eq(connectionNotes.otherId, otherId));
  if (unique.length === 0) await db.delete(connectionNotes).where(note);
  else
    await db
      .insert(connectionNotes)
      .values({ userId, otherId, tags: unique })
      .onConflictDoUpdate({ target: [connectionNotes.userId, connectionNotes.otherId], set: { tags: unique } });
  return unique;
}
