import { SIGNS_IN, type Connection, type DetailsShown, type TeamOverview, type TeamStudy } from "@annotinder/contracts";
import { eq, sql } from "drizzle-orm";
import { row, rows, type Db } from "../db/index.js";
import { anyOf } from "../db/sql.js";
import { users } from "../db/schema/index.js";
import { publicTitle } from "./claimLinks.js";
import { connectionsOf } from "./connections.js";
import { HttpError } from "./http.js";

// A signed-in coder's team studies, for the coder's page
// (docs/coder-identity.md §5): those they joined, leaving them, and asking
// for their data to be deleted (§8).

interface TeamStudyRow {
  studyId: number;
  deployment: string;
  title: string | null;
  joinedAt: Date | null;
  leftAt: Date | null;
  requested: boolean;
  hasSessions: boolean;
}

/** The coder's team studies (joined, or where they asked for deletion), their connections, and who sees their details. */
export async function teamOverview(db: Db, userId: number): Promise<TeamOverview> {
  const found = await rows<TeamStudyRow>(
    db,
    sql`SELECT studies.id AS "studyId", studies.public_id AS deployment, (${publicTitle}) AS title,
          c.joined_at AS "joinedAt", c.left_at AS "leftAt", r.user_id IS NOT NULL AS requested,
          EXISTS (SELECT 1 FROM coder_sessions cs WHERE cs.study_id = studies.id AND cs.coder = c.coder) AS "hasSessions"
        FROM studies
        LEFT JOIN coders c ON c.study_id = studies.id AND c.user_id = ${userId} AND ${anyOf(sql`c.joined_by`, SIGNS_IN)}
        LEFT JOIN coder_deletion_requests r ON r.study_id = studies.id AND r.user_id = ${userId}
        WHERE studies.kind = 'team' AND (c.joined_at IS NOT NULL OR r.user_id IS NOT NULL)
        ORDER BY coalesce(c.joined_at, r.requested_at) DESC, studies.id DESC`,
  );
  const connections = await connectionsOf(db, userId);
  const studies = await Promise.all(
    found.map(async (r) => toTeamStudy(r, await researchersOf(db, r.studyId, connections))),
  );
  const [me] = await db.select({ detailsShown: users.detailsShown }).from(users).where(eq(users.id, userId));
  return { studies, connections, detailsShown: me?.detailsShown ?? "shared" };
}

function toTeamStudy(r: TeamStudyRow, researchers: TeamStudy["researchers"]): TeamStudy {
  return {
    deployment: r.deployment,
    title: r.title,
    joinedAt: r.joinedAt && new Date(r.joinedAt),
    leftAt: r.leftAt && new Date(r.leftAt),
    deletion: r.requested ? (r.hasSessions ? "requested" : "done") : null,
    researchers,
  };
}

/** A study's registered users with a role: name and address as the coder's connections show them (else hidden). */
async function researchersOf(db: Db, studyId: number, connections: Connection[]): Promise<TeamStudy["researchers"]> {
  const found = await rows<{ userId: number; contact: boolean }>(
    db,
    sql`SELECT DISTINCT u.id AS "userId", u.id = s.contact_user_id AS contact
        FROM roles r JOIN users u ON u.id = r.user_id JOIN studies s ON s.id = r.study_id
        WHERE r.study_id = ${studyId} AND r.email_domain IS NULL AND u.registered_at IS NOT NULL
        ORDER BY contact DESC, "userId"`,
  );
  const known = new Map(connections.map((c) => [c.userId, c]));
  return found.map(({ userId, contact }) => {
    const connection = known.get(userId);
    return { userId, contact, name: connection?.name ?? null, email: connection?.email ?? null };
  });
}

/**
 * The coder leaves a team's study they joined: no more units (those
 * reserved for them are free again); their answers stay. With `deleteData`
 * they also ask for their data to be deleted: each of their sessions
 * carries the request for the researchers, and the coder's page shows when
 * none is left. 404 for a study they didn't join.
 */
export async function leaveStudy(db: Db, userId: number, deployment: string, deleteData: boolean): Promise<number> {
  const coder = await row<{ studyId: number; coder: string }>(
    db,
    sql`SELECT c.study_id AS "studyId", c.coder FROM coders c JOIN studies s ON s.id = c.study_id
        WHERE s.public_id = ${deployment} AND c.user_id = ${userId} AND c.joined_at IS NOT NULL`,
  );
  if (!coder) throw new HttpError(404, "You didn't join this study");
  const { studyId } = coder;
  const theirs = sql`SELECT id FROM coder_sessions WHERE study_id = ${studyId} AND coder = ${coder.coder}`;
  await db.execute(
    sql`UPDATE coders SET left_at = coalesce(left_at, now()) WHERE study_id = ${studyId} AND coder = ${coder.coder}`,
  );
  await db.execute(sql`DELETE FROM unit_leases WHERE study_id = ${studyId} AND session_id IN (${theirs})`);
  if (deleteData) {
    await db.execute(
      sql`INSERT INTO coder_deletion_requests (study_id, user_id) VALUES (${studyId}, ${userId}) ON CONFLICT DO NOTHING`,
    );
    await db.execute(
      sql`UPDATE coder_sessions SET deletion_request = jsonb_build_object('at', now())
          WHERE id IN (${theirs}) AND deletion_request IS NULL`,
    );
  }
  return studyId;
}

/** Who among the user's connections sees their name and address. */
export async function setDetailsShown(db: Db, userId: number, detailsShown: DetailsShown): Promise<void> {
  await db.update(users).set({ detailsShown }).where(eq(users.id, userId));
}
