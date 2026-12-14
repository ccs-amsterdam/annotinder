import {
  DEFAULT_DISTRIBUTION,
  deployIssue,
  distributionDivide,
  distributionProblems,
  loopsWithoutAgreement,
  oneWay,
  oneWayOpen,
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
import { waysInUse } from "./coderChanges.js";
import { HttpError } from "./http.js";
import { stableJson } from "./stableJson.js";

// Which units coders get (contracts distribution.ts): a study setting
// Settings saves as a draft (`studies.distribution`), and deploying applies
// (`deployments.distribution`). Every coder has their own way
// (`coders.distribution`): with one way, the study's; in a Mixed study the
// way chosen when adding them, or their link's. Once coders are in, one way
// can be saved only if it is theirs: the change is to Mixed.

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

/** The draft and the deployed distribution, and the ways the coders who are in have. */
export async function getDistribution(db: Db, studyId: number): Promise<DistributionResponse> {
  return {
    draft: await draftDistribution(db, studyId),
    deployed: await deployedDistribution(db, studyId),
    inUse: await waysInUse(db, studyId),
  };
}

/** The distribution coders get: as deployed; before the first deploy, as the draft says. */
export async function currentDistribution(db: Db, studyId: number): Promise<Distribution> {
  return (await deployedDistribution(db, studyId)) ?? (await draftDistribution(db, studyId));
}

/**
 * How a new coder gets units: the current distribution's one way; in a
 * Mixed study the way given (`given`, chosen when adding them; 400
 * without). A way given in a study with one way must be that way (400).
 */
export async function newCoderDistribution(
  db: Db,
  studyId: number,
  given?: DistributionMode,
): Promise<DistributionMode> {
  const one = oneWay(await currentDistribution(db, studyId));
  if (one && given !== undefined && given !== one) throw oneWayOnly();
  if (one) return one;
  if (given === undefined)
    throw new HttpError(
      400,
      "Coders of this study get units in more than one way (Mixed): say how these coders get them",
    );
  return given;
}

/**
 * Why a distribution can't be saved or deployed now: it is one way, and
 * coders who are in get units another way (they keep theirs: the change is
 * to Mixed). Null: it can.
 */
export async function otherWaysProblem(db: Db, studyId: number, distribution: Distribution): Promise<string | null> {
  const one = oneWay(distribution);
  if (!one || oneWayOpen(one, await waysInUse(db, studyId))) return null;
  return "Coders who are in get units another way: choose Mixed (they keep their way, and you choose one for new coders), or the one way every coder who can still continue has";
}

/** 400 for a way given to a coder in a study with one way: only a Mixed study has a way per coder. */
export const oneWayOnly = () =>
  new HttpError(400, "Every coder of this study gets units one way: choose Mixed in Settings first");

/**
 * Saves the draft distribution. A set per coder needs a way of joining
 * that can have it (400, contracts `ownUnitsProblem`); one way, that no
 * coder who is in gets units another way (409 `coders_other_way`).
 */
export async function putDistribution(
  db: Db,
  studyId: number,
  { distribution }: DistributionWrite,
  join: Join | null,
): Promise<void> {
  const problem = distribution.mode === "own" ? ownUnitsProblem(join) : null;
  if (problem) throw new HttpError(400, problem);
  const otherWays = await otherWaysProblem(db, studyId, distribution);
  if (otherWays) throw new HttpError(409, otherWays, "coders_other_way");
  await db.update(studies).set({ distribution }).where(eq(studies.id, studyId));
}

/** Whether two distributions are the same. */
export const sameDistribution = (a: Distribution, b: Distribution): boolean => stableJson(a) === stableJson(b);

/**
 * What is wrong with a distribution for a design (`items`) and a way of
 * joining, as a deploy error: the way (`distribution_invalid`) or the
 * numbers (`divide_invalid`); loops that draw units without an agreement
 * question as a warning.
 */
export function distributionIssues(
  distribution: Distribution,
  items: readonly unknown[],
  join: Join | null,
): DeployIssue[] {
  const problems = distributionProblems(distribution, items, join);
  // A set per coder is the way (Settings); else they are the numbers (Coders page)
  if (problems.length > 0)
    return [deployIssue(distribution.mode === "own" ? "distribution_invalid" : "divide_invalid", { problems })];
  const loops = loopsWithoutAgreement(distribution, items);
  const agree = distributionDivide(distribution)?.until?.agree;
  return loops.length > 0 && agree !== undefined ? [deployIssue("agreement_missing", { loops, agree })] : [];
}
