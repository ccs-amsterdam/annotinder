import {
  defaultDistribution,
  deployIssue,
  distributionProblems,
  loopsWithoutAgreement,
  type CoderKind,
  type DeployIssue,
  type Distribution,
  type DistributionResponse,
} from "@annotinder/contracts";
import { eq } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { deployments, studies } from "../db/schema/index.js";
import { HttpError } from "./http.js";
import { stableJson } from "./stableJson.js";

// Which units coders get (contracts distribution.ts): a study setting the
// Coders page saves as a draft (`studies.distribution`), and deploying
// applies (`deployments.distribution`).

/** The draft distribution: as saved, or the default for the study's kind of coders (expert coders while not chosen). 404 for a study that doesn't exist. */
export async function draftDistribution(db: Db, studyId: number): Promise<Distribution> {
  const [study] = await db
    .select({ distribution: studies.distribution, coderKind: studies.coderKind })
    .from(studies)
    .where(eq(studies.id, studyId));
  if (!study) throw new HttpError(404, "Study not found");
  return study.distribution ?? defaultDistribution(study.coderKind ?? "expert");
}

/** The draft and the deployed distribution. */
export async function getDistribution(db: Db, studyId: number): Promise<DistributionResponse> {
  const [deployed] = await db
    .select({ distribution: deployments.distribution })
    .from(deployments)
    .where(eq(deployments.studyId, studyId));
  return { draft: await draftDistribution(db, studyId), deployed: deployed?.distribution ?? null };
}

/** Saves the draft distribution. Own units are expert coders' only (400 for a crowd's study). */
export async function putDistribution(db: Db, studyId: number, distribution: Distribution): Promise<void> {
  const [study] = await db.select({ coderKind: studies.coderKind }).from(studies).where(eq(studies.id, studyId));
  if (study?.coderKind === "crowd" && distribution.mode === "own")
    throw new HttpError(400, "A crowd has no coder sets: give every coder all units, or divide them");
  await db.update(studies).set({ distribution }).where(eq(studies.id, studyId));
}

/** Whether two distributions are the same. */
export const sameDistribution = (a: Distribution, b: Distribution): boolean => stableJson(a) === stableJson(b);

/**
 * What is wrong with a distribution for a design (`items`) and who codes
 * (`kind`), as a deploy error; loops that draw units without an agreement
 * question as a warning.
 */
export function distributionIssues(
  distribution: Distribution,
  items: readonly unknown[],
  kind: CoderKind,
): DeployIssue[] {
  const problems = distributionProblems(distribution, items, kind);
  if (problems.length > 0) return [deployIssue("distribution_invalid", { problems })];
  const loops = loopsWithoutAgreement(distribution, items);
  const agree = distribution.mode === "divided" ? distribution.divide.until?.agree : undefined;
  return loops.length > 0 && agree !== undefined ? [deployIssue("agreement_missing", { loops, agree })] : [];
}
