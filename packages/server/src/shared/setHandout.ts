import { CODER_SET, nameOfLogin, signupAllows, uniqueName, type CoderSignup } from "@annotinder/contracts";
import { and, eq, sql } from "drizzle-orm";
import { rows, type Db } from "../db/index.js";
import { lockUnits } from "../db/locks.js";
import { coders } from "../db/schema/index.js";
import { addOwner } from "./coderSets.js";
import { HttpError } from "./http.js";
import { insertCoders, lockCoders } from "./studyCoders.js";

// Expert coders who sign themselves up, and coder sets handed out as coders
// come (docs/plans/coders-and-distribution.md §4.6; the study's
// `coder_signup`, contracts coderSignup.ts).

/** "This study is full": no new expert coder, or no set left for one (403 `study_full`). */
export const studyFull = () => new HttpError(403, "This study is full", "study_full");

/**
 * Makes the address that signed in an expert coder of the study, if its
 * sign-up lets it (`signupAllows`; else 403 `email_not_allowed`) and the
 * study has fewer expert coders than its maximum (else 403 `study_full`).
 * Their name is their name at the login provider, else the address (made
 * unique: "Kim Jansen 2"). Returns their id.
 */
export async function signUpExpert(
  db: Db,
  studyId: number,
  login: { email: string; name?: string | null },
  signup: CoderSignup,
): Promise<string> {
  const { email } = login;
  if (!signupAllows(signup, email))
    throw new HttpError(403, "This email address has no access to this study", "email_not_allowed");
  await lockCoders(db, studyId);
  const experts = await db
    .select({ name: coders.name })
    .from(coders)
    .where(and(eq(coders.studyId, studyId), eq(coders.kind, "expert")));
  if (signup.maxCoders !== null && experts.length >= signup.maxCoders) throw studyFull();
  const taken = new Set(experts.flatMap((c) => (c.name ? [c.name.toLowerCase()] : [])));
  const name = uniqueName(nameOfLogin(login.name, email), taken);
  const [made] = await insertCoders(db, studyId, [{ kind: "expert", name, email: email.toLowerCase() }]);
  return made!.coder;
}

/** Natural order of set names: set2 before set10. */
const natural = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

/**
 * Gives the coder the next deployed set of `coder_set` nobody has (with
 * units, in a natural order), after giving back the sets that waited too
 * long (`releaseIdleSets`, when the study gives sets back). Returns it with its number of units, or null
 * when none is left. The caller bumps the deployment's revision.
 */
export async function claimNextSet(
  db: Db,
  studyId: number,
  coder: string,
  signup: CoderSignup,
): Promise<{ name: string; units: number } | null> {
  await lockUnits(db, studyId, "write");
  if (signup.idleHours !== null) await releaseIdleSets(db, studyId, signup.idleHours);
  const free = await rows<{ name: string; units: number }>(
    db,
    sql`
    SELECT s.name, count(m.unit_id)::int AS units FROM unit_sets s
    JOIN unit_set_members m ON m.set_id = s.id
    WHERE s.study_id = ${studyId} AND s.live AND s.grp = ${CODER_SET}
      AND NOT EXISTS (SELECT 1 FROM coder_set_owners o WHERE o.study_id = ${studyId} AND o.set_name = s.name)
    GROUP BY s.name`,
  );
  const next = free.sort((a, b) => natural(a.name, b.name))[0];
  if (!next) return null;
  await addOwner(db, studyId, next.name, coder);
  return next;
}

/**
 * Gives back the sets whose coder hasn't started on them (got or answered
 * none of their units) and was given them more than `idleHours` ago,
 * without coding since (no answer, no new session). Returns how many.
 */
export async function releaseIdleSets(db: Db, studyId: number, idleHours: number): Promise<number> {
  const since = sql`now() - make_interval(hours => ${idleHours})`;
  const released = await rows<{ set_name: string }>(
    db,
    sql`
    DELETE FROM coder_set_owners o
    WHERE o.study_id = ${studyId} AND o.assigned < ${since}
      AND NOT EXISTS (
        SELECT 1 FROM unit_sets s
        JOIN unit_set_members m ON m.set_id = s.id
        JOIN coder_sessions cs ON cs.study_id = ${studyId} AND cs.coder = o.coder
        WHERE s.study_id = ${studyId} AND s.live AND s.grp = ${CODER_SET} AND s.name = o.set_name
          AND (EXISTS (SELECT 1 FROM unit_serves us WHERE us.session_id = cs.id AND us.unit_id = m.unit_id)
            OR EXISTS (SELECT 1 FROM annotation_values a WHERE a.session_id = cs.id AND a.unit_id = m.unit_id
              AND a.retired_at IS NULL)))
      AND NOT EXISTS (
        SELECT 1 FROM coder_sessions cs WHERE cs.study_id = ${studyId} AND cs.coder = o.coder
          AND (cs.created >= ${since} OR EXISTS (
            SELECT 1 FROM annotation_values a WHERE a.session_id = cs.id AND a.updated >= ${since})))
    RETURNING o.set_name`,
  );
  return released.length;
}

/**
 * The hourly sweep: gives back idle sets in every study that hands sets out
 * (`handsOutSets`) and gives them back (`idleHours`); `changed` gets the studies that gave any back (their
 * coders' runtimes re-read who has which set).
 */
export async function releaseIdleSetsEverywhere(db: Db, changed: (studyId: number) => Promise<unknown>): Promise<void> {
  const handing = await rows<{ id: number; idle: number }>(
    db,
    sql`SELECT id, (coder_signup->>'idleHours')::int AS idle FROM studies
      WHERE ((coder_signup->>'open')::boolean OR (coder_signup->>'moreSets')::boolean)
        AND coder_signup->>'idleHours' IS NOT NULL`,
  );
  for (const study of handing) {
    const released = await db.transaction(async (tx) => {
      await lockUnits(tx, study.id, "write");
      return releaseIdleSets(tx, study.id, study.idle);
    });
    if (released > 0) await changed(study.id);
  }
}
