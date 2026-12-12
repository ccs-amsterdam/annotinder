import {
  DEFAULT_BLOCK_MESSAGE,
  DEFAULT_DISTRIBUTION,
  type AffectedCoders,
  type CoderChange,
  type CoderChanges,
  type Distribution,
  type ExistingCoders,
  type Join,
} from "@annotinder/contracts";
import { eq, sql, type SQL } from "drizzle-orm";
import { rows, type Db } from "../db/index.js";
import { anyOf } from "../db/sql.js";
import { coders, deployments, studies, type CoderChoices } from "../db/schema/index.js";
import { HttpError } from "./http.js";
import { stableJson } from "./stableJson.js";
import { blockCoders } from "./studyCoders.js";

// A draft setting that affects coders who are in (contracts join.ts
// `CoderChange`): sign-in turned on while coders joined by the link, or
// another way of getting units than some coders have. Saving the draft asks
// what happens to them (`storeChoice`), and the deploy does it
// (`applyCoderChoices`). Before the first deploy nobody is in.

/** The setting a change is of. */
type Setting = "join" | "distribution";

/** A change, with the coders it is about who can still continue. */
interface Change extends CoderChange {
  coders: string[];
}

/** Where a coder stands: they can go on, they finished but can reopen, or they finished for good. */
type Standing = "open" | "reopenable" | "finished";

/**
 * The study's coders that match `which` (on `coders c`) and aren't blocked,
 * with where they stand by their latest session: `open` without a session
 * or with one that hasn't ended; `reopenable` once it is complete and can
 * still be reopened (runtime sessionEnd.ts `reopen`: within the study's
 * reopen time, no deletion request); else `finished`.
 */
function standings(db: Db, studyId: number, which: SQL): Promise<{ coder: string; standing: Standing }[]> {
  return rows(
    db,
    sql`WITH latest AS (
          SELECT DISTINCT ON (s.coder) s.coder, s.ended, s.deletion_request FROM coder_sessions s
          WHERE s.study_id = ${studyId} ORDER BY s.coder, s.id DESC
        )
        SELECT c.coder, CASE
          WHEN l.coder IS NULL OR l.ended IS NULL THEN 'open'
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

/** What is deployed, and what was answered about the coders who are in. */
async function deployedSettings(db: Db, studyId: number) {
  const [found] = await db
    .select({ join: deployments.join, distribution: deployments.distribution, choices: studies.coderChoices })
    .from(deployments)
    .innerJoin(studies, eq(studies.id, deployments.studyId))
    .where(eq(deployments.studyId, studyId));
  return found;
}

/** A change with the stored answer, if that is one of its choices. */
const answered = (change: Change | null, choices: CoderChoices, setting: Setting): Change | null => {
  const choice = choices[setting];
  if (!change || !choice || !change.choices.includes(choice)) return change && { ...change, choice: null };
  const blockMessage = choice === "block" ? (choices.blockMessages?.[setting] ?? null) : undefined;
  return { ...change, choice, ...(blockMessage !== undefined ? { blockMessage } : {}) };
};

/**
 * What the draft way of joining (`draft`) does to coders who are in: it
 * turns sign-in on while coders who joined by the link can still continue.
 */
export async function joinChange(db: Db, studyId: number, draft: Join | null): Promise<Change | null> {
  const deployed = await deployedSettings(db, studyId);
  if (!deployed || deployed.join?.signIn || !draft?.signIn) return null;
  const byLink = sql`c.joined_by IN ('participant_id', 'public')`;
  return answered(await changeFor(db, studyId, byLink, ["keep", "block"]), deployed.choices, "join");
}

/**
 * What the draft distribution (`draft`) does to coders who are in: it isn't
 * the deployed one, and coders who can still continue get units another
 * way. They can't be moved to a set per coder.
 */
export async function distributionChange(db: Db, studyId: number, draft: Distribution): Promise<Change | null> {
  const deployed = await deployedSettings(db, studyId);
  if (!deployed || stableJson(deployed.distribution) === stableJson(draft)) return null;
  const choices: ExistingCoders[] = draft.mode === "own" ? ["keep", "block"] : ["keep", "move", "block"];
  const otherWay = sql`c.distribution <> ${draft.mode}`;
  return answered(await changeFor(db, studyId, otherWay, choices), deployed.choices, "distribution");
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
  const [study] = await db
    .select({ join: studies.join, distribution: studies.distribution })
    .from(studies)
    .where(eq(studies.id, studyId));
  return {
    join: shown(await joinChange(db, studyId, study?.join ?? null)),
    distribution: shown(await distributionChange(db, studyId, study?.distribution ?? DEFAULT_DISTRIBUTION)),
  };
}

/**
 * Stores what happens to the coders a draft's change is about (`given`),
 * for the deploy, and with `block` what they are told (`blockMessage`;
 * the default text is not stored). A change needs an answer that is one
 * of its choices (409 `existing_coders_choice`, with the change; 400 for
 * another answer); without a change, an answer stored before is cleared.
 */
export async function storeChoice(
  db: Db,
  studyId: number,
  setting: Setting,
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
  const [study] = await db
    .select({ choices: studies.coderChoices })
    .from(studies)
    .where(eq(studies.id, studyId))
    .for("update");
  const stored: CoderChoices = { ...study?.choices };
  const messages = { ...stored.blockMessages };
  delete stored[setting];
  delete messages[setting];
  if (change) stored[setting] = given;
  if (change && given === "block" && blockMessage && blockMessage !== DEFAULT_BLOCK_MESSAGE)
    messages[setting] = blockMessage;
  if (Object.keys(messages).length > 0) stored.blockMessages = messages;
  else delete stored.blockMessages;
  await db.update(studies).set({ coderChoices: stored }).where(eq(studies.id, studyId));
}

/**
 * A deploy applies the stored answers to the coders the changes are about
 * now, then forgets the answers: `move` gives them the new way of getting
 * units, `block` blocks them, `keep` (or no answer) leaves them as they are.
 */
export async function applyCoderChoices(
  db: Db,
  studyId: number,
  draft: { join: Join | null; distribution: Distribution },
): Promise<void> {
  const join = await joinChange(db, studyId, draft.join);
  const distribution = await distributionChange(db, studyId, draft.distribution);
  if (join?.choice === "block") await blockCoders(db, studyId, join.coders, true, join.blockMessage);
  if (distribution?.choice === "block")
    await blockCoders(db, studyId, distribution.coders, true, distribution.blockMessage);
  if (distribution?.choice === "move")
    await db
      .update(coders)
      .set({ distribution: draft.distribution.mode })
      .where(sql`${eq(coders.studyId, studyId)} AND ${anyOf(coders.coder, distribution.coders)}`);
  await db.update(studies).set({ coderChoices: {} }).where(eq(studies.id, studyId));
}
