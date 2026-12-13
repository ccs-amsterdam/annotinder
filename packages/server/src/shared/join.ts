import {
  ownUnitsProblem,
  signupAllows,
  type CoderSignup,
  type DistributionMode,
  type ExistingCoders,
  type Join,
} from "@annotinder/contracts";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { coders, deployments, studies } from "../db/schema/index.js";
import { joinChange, storeChoice } from "./coderChanges.js";
import { draftDistribution } from "./distribution.js";
import { HttpError } from "./http.js";
import { checkNewCoders } from "./limits.js";
import { stableJson } from "./stableJson.js";
import { insertCoders, lockCoders, signsInWhere, type StudyCoder } from "./studyCoders.js";

// How coders join a study (contracts join.ts): a study setting Settings
// saves as a draft (`studies.join`), and deploying applies
// (`deployments.join`). It decides how new coders get in: a coder who is in
// gets back in the way they joined.

/** The draft way of joining (null: not chosen yet). 404 for a study that doesn't exist. */
export async function draftJoin(db: Db, studyId: number): Promise<Join | null> {
  const [study] = await db.select({ join: studies.join }).from(studies).where(eq(studies.id, studyId));
  if (!study) throw new HttpError(404, "Study not found");
  return study.join;
}

/** How coders join now: as deployed (null: not deployed, or deployed before it was chosen). */
export async function deployedJoin(db: Db, studyId: number): Promise<Join | null> {
  const [deployed] = await db
    .select({ join: deployments.join })
    .from(deployments)
    .where(eq(deployments.studyId, studyId));
  return deployed?.join ?? null;
}

/** Whether two ways of joining are the same. */
export const sameJoin = (a: Join | null, b: Join | null): boolean => stableJson(a) === stableJson(b);

/**
 * Saves the draft way of joining. Refused (400, contracts
 * `ownUnitsProblem`) while the draft distribution is a set per coder and it
 * can't have one. When it turns sign-in on while coders who joined by the
 * link can still continue, the request says what happens to them at the
 * deploy (`existingCoders`; 409 `existing_coders_choice` without), and
 * with `block` what they are told (`blockMessage`).
 */
export async function putJoin(
  db: Db,
  studyId: number,
  join: Join,
  existingCoders?: ExistingCoders,
  blockMessage?: string,
): Promise<void> {
  const problem = (await draftDistribution(db, studyId)).mode === "own" ? ownUnitsProblem(join) : null;
  if (problem) throw new HttpError(400, problem);
  const change = await joinChange(db, studyId, join);
  await storeChoice(db, studyId, change, existingCoders, blockMessage);
  await db.update(studies).set({ join }).where(eq(studies.id, studyId));
}

/**
 * Makes the address that signed in a coder of the study (`joined_by:
 * signup`), if its sign-up lets it (`signupAllows`; else 403
 * `email_not_allowed`) and the study has fewer coders who sign in than its
 * maximum and its owner's limits (else 403 `study_full`), getting units
 * the way of the link they signed up by (`distribution`). Without a name:
 * it comes from the login (`confirmCoderEmail`).
 */
export async function signUpCoder(
  db: Db,
  studyId: number,
  email: string,
  signup: CoderSignup,
  distribution: DistributionMode,
): Promise<StudyCoder> {
  if (!signupAllows(signup, email))
    throw new HttpError(403, "This email address has no access to this study", "email_not_allowed");
  await lockCoders(db, studyId);
  const signedIn = await db.$count(coders, and(eq(coders.studyId, studyId), signsInWhere));
  if (signup.maxCoders !== null && signedIn >= signup.maxCoders)
    throw new HttpError(403, "This study is full", "study_full");
  await checkNewCoders(db, studyId, { added: 1, signIn: true, code: "study_full" });
  const [made] = await insertCoders(db, studyId, [{ joinedBy: "signup", email: email.toLowerCase(), distribution }]);
  return made!;
}
