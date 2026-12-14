import {
  DEFAULT_BLOCK_MESSAGE,
  type AffectedCoders,
  type CoderChange,
  type CoderChanges,
  type DistributionMode,
  type ExistingCoders,
  type Join,
} from "@annotinder/contracts";
import { eq, sql, type SQL } from "drizzle-orm";
import { rows, type Db } from "../db/index.js";
import { deployments, studies, type CoderChoices } from "../db/schema/index.js";
import { HttpError } from "./http.js";
import { blockCoders } from "./studyCoders.js";

// The coders who are in, and a draft way of joining that affects them
// (contracts join.ts `CoderChange`): sign-in turned on while coders joined
// by the link. Saving the draft asks what happens to them (`storeChoice`),
// and the deploy does it (`applyCoderChoices`). Before the first deploy
// nobody is in. (How coders get units asks nothing: shared/distribution.ts.)

/** A change, with the coders it is about who can still continue. */
interface Change extends CoderChange {
  coders: string[];
}

/** Where a coder stands: they can go on, they finished but can reopen, or they finished for good. */
type Standing = "open" | "reopenable" | "finished";

/**
 * The study's coders that match `which` (on `coders c`) and aren't blocked,
 * with how they get units and where they stand by their latest session: `open` without a session
 * or with one that hasn't ended, within the time to finish; `reopenable` once it is complete and can
 * still be reopened (runtime sessionEnd.ts `reopen`: within the study's
 * reopen time and the time to finish, no deletion request); else `finished`.
 */
function standings(
  db: Db,
  studyId: number,
  which: SQL,
): Promise<{ coder: string; distribution: DistributionMode; standing: Standing }[]> {
  return rows(
    db,
    sql`WITH latest AS (
          SELECT DISTINCT ON (s.coder) s.coder, s.ended, s.deletion_request,
            least(s.created + st.finish_minutes * interval '1 minute', st.finish_by) AS deadline
          FROM coder_sessions s JOIN studies st ON st.id = s.study_id
          WHERE s.study_id = ${studyId} ORDER BY s.coder, s.id DESC
        )
        SELECT c.coder, c.distribution, CASE
          WHEN l.coder IS NULL THEN 'open'
          WHEN l.deadline IS NOT NULL AND l.deadline <= now() THEN 'finished'
          WHEN l.ended IS NULL THEN 'open'
          WHEN l.ended->>'outcome' = 'complete' AND l.deletion_request IS NULL AND (st.reopen_minutes IS NULL
            OR (l.ended->>'at')::timestamptz + st.reopen_minutes * interval '1 minute' > now()) THEN 'reopenable'
          ELSE 'finished' END AS standing
        FROM coders c JOIN studies st ON st.id = c.study_id LEFT JOIN latest l ON l.coder = c.coder
        WHERE c.study_id = ${studyId} AND c.blocked_at IS NULL AND ${which}
        ORDER BY c.created, c.coder`,
  );
}

/** A change about the coders that match `which`; null when none of them can still continue. */
async function changeFor(db: Db, studyId: number, which: SQL, choices: ExistingCoders[]): Promise<Change | null> {
  const found = await standings(db, studyId, which);
  const count = (standing: Standing) => found.filter((c) => c.standing === standing).length;
  const affected: AffectedCoders = {
    canContinue: count("open") + count("reopenable"),
    reopenable: count("reopenable"),
    finished: count("finished"),
  };
  if (affected.canContinue === 0) return null;
  const continuing = found.filter((c) => c.standing !== "finished").map((c) => c.coder);
  return { choice: null, choices, affected, coders: continuing };
}

/**
 * The ways of getting units the coders who are in have (contracts
 * `DistributionResponse.inUse`): coders who aren't blocked and can still
 * continue (`standings`), once the study is deployed.
 */
export async function waysInUse(db: Db, studyId: number): Promise<DistributionMode[]> {
  if ((await db.$count(deployments, eq(deployments.studyId, studyId))) === 0) return [];
  const found = await standings(db, studyId, sql`true`);
  return [...new Set(found.filter((c) => c.standing !== "finished").map((c) => c.distribution))].sort();
}

/** What is deployed, and what was answered about the coders who are in. */
async function deployedSettings(db: Db, studyId: number) {
  const [found] = await db
    .select({ join: deployments.join, choices: studies.coderChoices })
    .from(deployments)
    .innerJoin(studies, eq(studies.id, deployments.studyId))
    .where(eq(deployments.studyId, studyId));
  return found;
}

/** A change with the stored answer, if that is one of its choices. */
const answered = (change: Change | null, choices: CoderChoices): Change | null => {
  if (!change) return null;
  const choice = choices.join;
  if (!choice || !change.choices.includes(choice)) return { ...change, choice: null };
  if (choice !== "block") return { ...change, choice };
  return { ...change, choice, blockMessage: choices.blockMessages?.join ?? null };
};

/**
 * What the draft way of joining (`draft`) does to coders who are in: it
 * turns sign-in on while coders who joined by the link can still continue.
 */
export async function joinChange(db: Db, studyId: number, draft: Join | null): Promise<Change | null> {
  const deployed = await deployedSettings(db, studyId);
  if (!deployed || deployed.join?.signIn || !draft?.signIn) return null;
  const byLink = sql`c.joined_by IN ('participant_id', 'public')`;
  return answered(await changeFor(db, studyId, byLink, ["keep", "block"]), deployed.choices);
}

const shown = (change: Change | null): CoderChange | null =>
  change && {
    choice: change.choice,
    choices: change.choices,
    affected: change.affected,
    ...(change.blockMessage !== undefined ? { blockMessage: change.blockMessage } : {}),
  };

/** The draft's changes that affect coders who are in, counted now. */
export async function coderChanges(db: Db, studyId: number): Promise<CoderChanges> {
  const [study] = await db.select({ join: studies.join }).from(studies).where(eq(studies.id, studyId));
  return { join: shown(await joinChange(db, studyId, study?.join ?? null)) };
}

/**
 * Stores what happens to the coders the draft way of joining is about (`given`),
 * for the deploy, and with `block` what they are told (`blockMessage`;
 * the default text is not stored). A change needs an answer that is one
 * of its choices (409 `existing_coders_choice`, with the change; 400 for
 * another answer); without a change, an answer stored before is cleared.
 */
export async function storeChoice(
  db: Db,
  studyId: number,
  change: Change | null,
  given: ExistingCoders | undefined,
  blockMessage?: string,
): Promise<void> {
  if (change && given === undefined) {
    const message = "This affects coders who are in: say what happens to them (existingCoders)";
    throw new HttpError(409, message, "existing_coders_choice", undefined, { change: shown(change) });
  }
  if (change && !change.choices.includes(given!))
    throw new HttpError(400, `existingCoders: one of ${change.choices.join(", ")}`);
  const stored: CoderChoices = change ? { join: given } : {};
  if (change && given === "block" && blockMessage && blockMessage !== DEFAULT_BLOCK_MESSAGE)
    stored.blockMessages = { join: blockMessage };
  await db.update(studies).set({ coderChoices: stored }).where(eq(studies.id, studyId));
}

/**
 * A deploy applies the stored answer to the coders the change is about
 * now, then forgets it: `block` blocks them, `keep` (or no answer) leaves
 * them as they are.
 */
export async function applyCoderChoices(db: Db, studyId: number, draftJoin: Join | null): Promise<void> {
  const join = await joinChange(db, studyId, draftJoin);
  if (join?.choice === "block") await blockCoders(db, studyId, join.coders, true, join.blockMessage);
  await db.update(studies).set({ coderChoices: {} }).where(eq(studies.id, studyId));
}
