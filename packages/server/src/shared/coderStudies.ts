import { and, desc, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { SIGNS_IN, type CoderStudy } from "@annotinder/contracts";
import { anyOf } from "../db/sql.js";
import { rows, type Db } from "../db/index.js";
import {
  annotationValues as a,
  coderSessions,
  coders,
  deployments,
  designVersions,
  studies,
} from "../db/schema/index.js";

/**
 * Coders' sessions as studies for the coder home (contracts
 * `CoderStudySchema`): the deployed design's public title (never the
 * study's name: that is private), when the session started and was
 * last active, how it ended, and the units answered. Only studies that are
 * deployed and not suspended. `where`: which coders.
 */
export async function coderStudies(db: Db, where: SQL | undefined): Promise<CoderStudy[]> {
  const rows = await coderStudiesQuery(db, where);
  return rows.map((r) => {
    const lastActive = r.lastActive ? new Date(r.lastActive) : null;
    return {
      deployment: r.publicId,
      kind: r.kind,
      title: r.title,
      started: r.created,
      lastActive: lastActive && lastActive > r.created ? lastActive : r.created,
      ended: r.ended?.outcome ?? null,
      units: r.units,
    };
  });
}

/**
 * The sessions of this login's coders (coders who sign in) who aren't
 * blocked and haven't left: the session of a coder who joined by the link
 * is never found by a login.
 */
export function signedInSessionsOf(userId: number): SQL {
  const mine = and(
    eq(coders.studyId, coderSessions.studyId),
    eq(coders.coder, coderSessions.coder),
    eq(coders.userId, userId),
    inArray(coders.joinedBy, [...SIGNS_IN]),
    isNull(coders.blockedAt),
    isNull(coders.leftAt),
  );
  return sql`EXISTS (SELECT 1 FROM ${coders} WHERE ${mine})`;
}

/** The query of `coderStudies`. Its subqueries name the study too: the index `annotation_values_coder` starts with it. */
export function coderStudiesQuery(db: Db, where: SQL | undefined) {
  const ofSession = and(eq(a.studyId, coderSessions.studyId), eq(a.sessionId, coderSessions.id));
  const unitsAnswered = db
    .select({ n: sql<number>`count(DISTINCT ${a.unitId})::int` })
    .from(a)
    .where(and(ofSession, isNotNull(a.unitId), isNull(a.retiredAt)));
  const lastAnswer = sql<string | null>`(SELECT max(${a.updated}) FROM ${a} WHERE ${ofSession})`;
  return db
    .select({
      publicId: studies.publicId,
      kind: studies.kind,
      title: sql<string | null>`${designVersions.public}->>'title'`,
      created: coderSessions.created,
      ended: coderSessions.ended,
      units: sql<number>`(${unitsAnswered})`,
      lastActive: lastAnswer,
    })
    .from(coderSessions)
    .innerJoin(studies, eq(studies.id, coderSessions.studyId))
    .innerJoin(deployments, eq(deployments.studyId, coderSessions.studyId))
    .innerJoin(designVersions, eq(designVersions.id, deployments.designVersionId))
    .where(and(isNull(studies.suspendedAt), where))
    .orderBy(desc(sql`COALESCE(${lastAnswer}, ${coderSessions.created})`));
}

/**
 * The team studies where this login is a coder who may start and has
 * no session yet, for the coder home: one who hasn't joined, to join; one
 * who joined, where the researchers assign units (and the design has unit
 * blocks), only once they have units in the deployed `coder_set`. Not a blocked coder, nor one who left.
 * With the study's link, to start there. Only studies that are deployed, not
 * suspended, and have a link that takes new coders.
 */
export async function unopenedStudies(db: Db, userId: number): Promise<CoderStudy[]> {
  const found = await rows<{ publicId: string; title: string | null; secret: string }>(
    db,
    sql`SELECT s.public_id AS "publicId", dv.public->>'title' AS title, l.secret
        FROM coders c
        JOIN studies s ON s.id = c.study_id AND s.suspended_at IS NULL
        JOIN deployments d ON d.study_id = s.id
        JOIN design_versions dv ON dv.id = d.design_version_id
        JOIN LATERAL (
          SELECT secret FROM links WHERE study_id = s.id AND retired_at IS NULL AND revoked_at IS NULL ORDER BY id LIMIT 1
        ) l ON true
        WHERE c.user_id = ${userId} AND ${anyOf(sql`c.joined_by`, SIGNS_IN)} AND c.blocked_at IS NULL AND c.left_at IS NULL
          AND (c.joined_at IS NULL OR d.distribution->>'mode' <> 'own'
            OR NOT jsonb_path_exists(dv.items, 'lax $.**.type ? (@ == "unit_loop")')
            OR EXISTS (
            SELECT 1 FROM unit_sets us JOIN unit_set_members m ON m.set_id = us.id
            WHERE us.study_id = s.id AND us.live AND us.grp = 'coder_set' AND us.name = c.coder))
          AND NOT EXISTS (SELECT 1 FROM coder_sessions cs WHERE cs.study_id = c.study_id AND cs.coder = c.coder)
        ORDER BY s.id DESC`,
  );
  return found.map((r) => ({
    deployment: r.publicId,
    kind: "team" as const,
    title: r.title,
    started: null,
    lastActive: null,
    ended: null,
    units: 0,
    link: r.secret,
  }));
}
