import {
  DEFAULT_DISTRIBUTION,
  deployIssue,
  distributionProblems,
  loopsWithoutAgreement,
  ownUnitsProblem,
  type DeployIssue,
  type Distribution,
  type DistributionMode,
  type DistributionResponse,
  type DistributionWrite,
  type Join,
} from "@annotinder/contracts";
import { eq } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { deployments, studies } from "../db/schema/index.js";
import { distributionChange, storeChoice } from "./coderChanges.js";
import { HttpError } from "./http.js";
import { stableJson } from "./stableJson.js";

// Which units coders get (contracts distribution.ts): a study setting the
// Coders page saves as a draft (`studies.distribution`), and deploying
// applies (`deployments.distribution`). It is what new coders get: a coder
// keeps their own way (`coders.distribution`).

/** The draft distribution: as saved, or every coder all units. 404 for a study that doesn't exist. */
export async function draftDistribution(db: Db, studyId: number): Promise<Distribution> {
  const [study] = await db.select({ distribution: studies.distribution }).from(studies).where(eq(studies.id, studyId));
  if (!study) throw new HttpError(404, "Study not found");
  return study.distribution ?? DEFAULT_DISTRIBUTION;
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

/** How a coder made now gets units: as deployed; before the first deploy, as the draft says. */
export async function newCoderDistribution(db: Db, studyId: number): Promise<DistributionMode> {
  return ((await deployedDistribution(db, studyId)) ?? (await draftDistribution(db, studyId))).mode;
}

/**
 * Saves the draft distribution. A set per coder needs a way of joining
 * that can have it (400, contracts `ownUnitsProblem`). When coders who can
 * still continue get units another way, the request says what happens to
 * them at the deploy (`existingCoders`; 409 `existing_coders_choice` without),
 * and with `block` what they are told (`blockMessage`).
 */
export async function putDistribution(
  db: Db,
  studyId: number,
  { distribution, existingCoders, blockMessage }: DistributionWrite,
  join: Join | null,
): Promise<void> {
  const problem = distribution.mode === "own" ? ownUnitsProblem(join) : null;
  if (problem) throw new HttpError(400, problem);
  const change = await distributionChange(db, studyId, distribution);
  await storeChoice(db, studyId, "distribution", change, existingCoders, blockMessage);
  await db.update(studies).set({ distribution }).where(eq(studies.id, studyId));
}

/** Whether two distributions are the same. */
export const sameDistribution = (a: Distribution, b: Distribution): boolean => stableJson(a) === stableJson(b);

/**
 * What is wrong with a distribution for a design (`items`) and a way of
 * joining, as a deploy error; loops that draw units without an agreement
 * question as a warning.
 */
export function distributionIssues(
  distribution: Distribution,
  items: readonly unknown[],
  join: Join | null,
): DeployIssue[] {
  const problems = distributionProblems(distribution, items, join);
  if (problems.length > 0) return [deployIssue("distribution_invalid", { problems })];
  const loops = loopsWithoutAgreement(distribution, items);
  const agree = distribution.mode === "divided" ? distribution.divide.until?.agree : undefined;
  return loops.length > 0 && agree !== undefined ? [deployIssue("agreement_missing", { loops, agree })] : [];
}
