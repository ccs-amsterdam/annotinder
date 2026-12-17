import {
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
// ways its kind has (contracts `STUDY_KIND_MODES`).

/** The draft distribution: as saved, or the kind's default. 404 for a study that doesn't exist. */
export async function draftDistribution(db: Db, studyId: number): Promise<Distribution> {
  const [study] = await db
    .select({ distribution: studies.distribution, kind: studies.kind })
    .from(studies)
    .where(eq(studies.id, studyId));
  if (!study) throw new HttpError(404, "Study not found");
  return study.distribution ?? defaultDistribution(study.kind);
}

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

/** The draft and the deployed distribution. */
export async function getDistribution(db: Db, studyId: number): Promise<DistributionResponse> {
  return { draft: await draftDistribution(db, studyId), deployed: await deployedDistribution(db, studyId) };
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

/** What is wrong with a distribution for the study's kind, as a deploy error (`distribution_invalid`, the Coders page). */
export function distributionIssues(distribution: Distribution, kind: StudyKind): DeployIssue[] {
  const problem = distributionProblem(distribution, kind);
  return problem ? [deployIssue("distribution_invalid", { problems: [problem] })] : [];
}
