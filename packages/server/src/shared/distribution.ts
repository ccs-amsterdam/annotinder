import {
  type CodersSetup,
  defaultDistribution,
  deployIssue,
  distributionProblem,
  type DeployIssue,
  type Distribution,
  type DistributionResponse,
  type DistributionWrite,
  type StudyKind,
} from "@annotinder/contracts";
import { eq } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { deployments, studies } from "../db/schema/index.js";
import { HttpError } from "./http.js";
import { stableJson } from "./stableJson.js";

// Which units coders get (contracts distribution.ts): a study setting the
// Coders page saves as a draft (`studies.distribution`), and deploying
// applies (`deployments.distribution`). One way for the whole study, of the
// ways its kind has (contracts `STUDY_KIND_MODES`). So with the rest of the
// Coders setup (contracts `CodersSetup`): the most coders, the participant
// id, self sign-up, the study's as drafts and the deployment's as deployed.

/** A Coders setup: which units coders get, and the rest (contracts `CodersSetup`). */
export interface Setup {
  distribution: Distribution;
  setup: CodersSetup;
}

/** A row's Coders setup besides the distribution: a study's (the draft) or a deployment's (as deployed). */
export const codersSetupOf = (row: CodersSetup): CodersSetup => ({
  maxCoders: row.maxCoders,
  participantParam: row.participantParam,
  selfSignUp: row.selfSignUp,
});

/**
 * The draft Coders setup: the distribution as saved, or the kind's default
 * while the Coders page isn't set up (`setUp`: none saved yet), and the
 * study's most coders, participant id and self sign-up. 404 for a study
 * that doesn't exist.
 */
export async function draftSetup(db: Db, studyId: number): Promise<Setup & { setUp: boolean }> {
  const [study] = await db
    .select({
      distribution: studies.distribution,
      kind: studies.kind,
      maxCoders: studies.maxCoders,
      participantParam: studies.participantParam,
      selfSignUp: studies.selfSignUp,
    })
    .from(studies)
    .where(eq(studies.id, studyId));
  if (!study) throw new HttpError(404, "Study not found");
  return {
    distribution: study.distribution ?? defaultDistribution(study.kind),
    setup: codersSetupOf(study),
    setUp: study.distribution !== null,
  };
}

/**
 * The Coders setup a deploy applies: the draft (`apply`, and always on the
 * first deploy, `previous` undefined) or the deployed one. `setUp`: the
 * Coders page is set up, or the deployed setup is kept.
 */
export async function appliedSetup(
  db: Db,
  studyId: number,
  previous: typeof deployments.$inferSelect | undefined,
  apply: boolean,
): Promise<Setup & { setUp: boolean }> {
  if (previous && !apply) return { distribution: previous.distribution, setup: codersSetupOf(previous), setUp: true };
  return draftSetup(db, studyId);
}

/** Whether a deploy of this setup changes the deployed one (always the first). */
export const setupChanges = (previous: typeof deployments.$inferSelect | undefined, applied: Setup): boolean =>
  !previous ||
  !sameDistribution(previous.distribution, applied.distribution) ||
  stableJson(codersSetupOf(previous)) !== stableJson(applied.setup);

/** The draft distribution (`draftSetup`). */
export const draftDistribution = async (db: Db, studyId: number): Promise<Distribution> =>
  (await draftSetup(db, studyId)).distribution;

/** The draft distribution; 409 unless it says the researchers assign the units (mode `own`). */
export async function requireAssigning(db: Db, studyId: number): Promise<Distribution> {
  const distribution = await draftDistribution(db, studyId);
  if (distribution.mode !== "own")
    throw new HttpError(409, "Units are divided automatically: choose “I assign them” first", "not_assigning");
  return distribution;
}

/** The deployed distribution (null: not deployed). */
async function deployedDistribution(db: Db, studyId: number): Promise<Distribution | null> {
  const [deployed] = await db
    .select({ distribution: deployments.distribution })
    .from(deployments)
    .where(eq(deployments.studyId, studyId));
  return deployed?.distribution ?? null;
}

/** The draft and the deployed distribution, and whether the Coders page is set up. */
export async function getDistribution(db: Db, studyId: number): Promise<DistributionResponse> {
  const { distribution, setUp } = await draftSetup(db, studyId);
  return { draft: distribution, deployed: await deployedDistribution(db, studyId), setUp };
}

/** Saves the draft distribution, if it fits the study's kind (400 otherwise, contracts `distributionProblem`). */
export async function putDistribution(
  db: Db,
  studyId: number,
  { distribution }: DistributionWrite,
  kind: StudyKind,
): Promise<void> {
  const problem = distributionProblem(distribution, kind);
  if (problem) throw new HttpError(400, problem);
  await db.update(studies).set({ distribution }).where(eq(studies.id, studyId));
}

/** Whether two distributions are the same. */
export const sameDistribution = (a: Distribution, b: Distribution): boolean => stableJson(a) === stableJson(b);

/**
 * What is wrong with a distribution for the study's kind, as a deploy error
 * (`distribution_invalid`, the Coders page); a warning while the Coders page
 * isn't set up (`coders_not_set_up`: the kind's default applies).
 */
export function distributionIssues(distribution: Distribution, kind: StudyKind, setUp: boolean): DeployIssue[] {
  const problem = distributionProblem(distribution, kind);
  if (problem) return [deployIssue("distribution_invalid", { problems: [problem] })];
  return setUp ? [] : [deployIssue("coders_not_set_up", { kind })];
}
