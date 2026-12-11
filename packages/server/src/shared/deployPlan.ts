import {
  DEFAULT_NEW_UNITS_MESSAGE,
  DEPLOY_TOKEN_MINUTES,
  deployErrors,
  deployIssue,
  inviteKind,
  own,
  redirectSettings,
  splitIssues,
  undeclaredFields,
  type CoderKind,
  type DeployIssue,
  type Distribution,
  type DeploymentChanges,
  type DeploymentPlan,
  type DeploymentWrite,
} from "@annotinder/contracts";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { coders, designVersions, studies } from "../db/schema/index.js";
import { studyWho } from "./coderKind.js";
import { hmacHex, sameText, sha256Hex } from "./crypto.js";
import { stableJson } from "./stableJson.js";
import { assignmentChecks } from "./deployChecks.js";
import { distributionIssues, draftDistribution, sameDistribution } from "./distribution.js";
import { deploymentRow, designChangeWarnings } from "./deployments.js";
import { designVersionItems, designVersionUnits, itemsValid } from "./designVersions.js";
import { HttpError } from "./http.js";
import { anyUnitChanges, draftFingerprint, unitChanges } from "./units.js";

// What a deploy would do, without doing it (issue #22): the checks that
// can refuse it, the warnings it gives, and what it changes. The dry run
// (POST /deployment/check) shows it with a token; the deploy (PUT
// /deployment) plans again, so both say the same, and with the token
// deploys only if nothing changed since the dry run.

/** A plan, with what the server needs to deploy it and to sign it. */
export interface Plan extends Omit<DeploymentPlan, "token"> {
  /** A digest of everything the plan depends on (a token covers it). */
  fingerprint: string;
  /** Deploying changes nothing but `active` (pausing or resuming). */
  onlyActive: boolean;
}

/** What a plan is made from: the request, the design version to deploy, the study's settings, its deployment and draft distribution. */
interface PlanInputs {
  studyId: number;
  body: DeploymentWrite;
  version: typeof designVersions.$inferSelect;
  study: Pick<typeof studies.$inferSelect, "reopenMinutes" | "redirectUrls"> | undefined;
  /** The current deployment; undefined before the first deploy. */
  previous: Awaited<ReturnType<typeof deploymentRow>>;
  distribution: Distribution;
}

/** Loads what a plan is made from (404 for an unknown design version). */
async function planInputs(db: Db, studyId: number, body: DeploymentWrite): Promise<PlanInputs> {
  const [version] = await db
    .select()
    .from(designVersions)
    .where(and(eq(designVersions.studyId, studyId), eq(designVersions.id, body.designVersionId)));
  if (!version) throw new HttpError(404, "Design version not found");
  const [study] = await db
    .select({ reopenMinutes: studies.reopenMinutes, redirectUrls: studies.redirectUrls })
    .from(studies)
    .where(eq(studies.id, studyId));
  const previous = await deploymentRow(db, studyId);
  const distribution = await draftDistribution(db, studyId);
  return { studyId, body, version, study, previous, distribution };
}

/** What a deploy is for and changes: the plan as the API shows it, before its token. */
type PlanBody = Omit<Plan, "fingerprint" | "onlyActive">;

/** Plans a deploy (`body`) of a study: its checks, what it changes, and a fingerprint of all it depends on. */
export async function planDeployment(db: Db, studyId: number, body: DeploymentWrite): Promise<Plan> {
  const inputs = await planInputs(db, studyId, body);
  const { version, study, previous } = inputs;
  const { issues, firstDeploy } = await planChecks(db, inputs);
  const changes = await planChanges(db, inputs);
  const { errors, warnings } = splitIssues(issues);
  const plan: PlanBody = {
    designVersionId: version.id,
    errors,
    warnings,
    firstDeploy,
    changes,
    reopenMinutes: study?.reopenMinutes ?? null,
    newUnitsMessage: newUnitsMessageOf(inputs),
  };
  const fingerprint = await planFingerprint(db, inputs, plan);
  const onlyActive = !!previous && !changes.design && changes.units === null && !changes.distribution;
  return { ...plan, fingerprint, onlyActive };
}

/**
 * The checks that can refuse a deploy and the warnings it gives, and (the
 * first deploy) who it fixes as coders. Drafts may be saved with issues;
 * coders only ever get a valid design version, with who codes chosen, whose
 * unit fields are declared (docs/architecture.md §8.4).
 */
async function planChecks(
  db: Db,
  { studyId, body, version, study, previous, distribution }: PlanInputs,
): Promise<{ issues: DeployIssue[]; firstDeploy: Plan["firstDeploy"] }> {
  const items = designVersionItems(version);
  const { invite } = await studyWho(db, studyId);
  const designIssues = deployErrors(items, invite);
  if (invite === null || designIssues.length > 0 || !itemsValid(items, invite))
    return { issues: [deployIssue("design_invalid", { issues: designIssues })], firstDeploy: null };
  const undeclared = undeclaredFields(items, designVersionUnits(version).fields);
  if (undeclared.length > 0)
    return { issues: [deployIssue("undeclared_fields", { fields: undeclared })], firstDeploy: null };

  const issues: DeployIssue[] = [];
  // The units it runs: the drafts (`units`, and always the first time), or the deployed ones.
  const live = !body.units && !!previous;
  // Who gets which units: the distribution, and the columns with a role (docs/architecture.md §6)
  issues.push(...distributionIssues(distribution, items, inviteKind(invite)));
  issues.push(...(await assignmentChecks(db, studyId, items, { invite, distribution }, live)));
  if (previous) issues.push(...(await designChangeWarnings(db, studyId, previous.designVersionId, version.id)));
  // Panel return links are deployment settings: say which ones are missing
  for (const setting of redirectSettings(items))
    if (!own(study?.redirectUrls, setting)) issues.push(deployIssue("redirect_unset", { setting }));
  return { issues, firstDeploy: previous ? null : await firstDeployOf(db, studyId, inviteKind(invite)) };
}

/** The first deploy fixes who codes; a crowd's deletes the expert coders made before. */
async function firstDeployOf(db: Db, studyId: number, kind: CoderKind): Promise<Plan["firstDeploy"]> {
  const experts =
    kind === "crowd" ? await db.$count(coders, and(eq(coders.studyId, studyId), eq(coders.kind, "expert"))) : 0;
  return { coderKind: kind, expertCodersDeleted: experts };
}

/** What a deploy changes: the design version, the units (when it deploys the drafts), the distribution. */
async function planChanges(db: Db, { studyId, body, version, previous, distribution }: PlanInputs) {
  const units = !previous || body.units ? await unitChanges(db, studyId) : null;
  const changes: DeploymentChanges = {
    design: previous?.designVersionId !== version.id,
    units: units !== null && (!previous || anyUnitChanges(units)) ? units : null,
    distribution: !previous || !sameDistribution(previous.distribution, distribution),
  };
  return changes;
}

/** The message for coders when new units come: the request's, else the deployment's, else the default. */
function newUnitsMessageOf({ body, previous }: PlanInputs): string | null {
  if (body.newUnitsMessage !== undefined) return body.newUnitsMessage;
  return previous ? previous.newUnitsMessage : DEFAULT_NEW_UNITS_MESSAGE;
}

/** A digest of the plan and everything deploying it depends on (a token covers it). */
async function planFingerprint(
  db: Db,
  { studyId, body, version, previous, distribution }: PlanInputs,
  plan: PlanBody,
): Promise<string> {
  return sha256Hex(
    stableJson({
      plan,
      studyId,
      deployed: previous ? { version: previous.version, active: previous.active } : null,
      revision: version.revision,
      active: body.active,
      // What deploying applies of which units coders get
      distribution,
      // The draft units and sets matter when they are deployed
      draft: body.units || !previous ? await draftFingerprint(db, studyId) : null,
    }),
  );
}

/** The token that confirms deploying a plan, for `DEPLOY_TOKEN_MINUTES`: `<expires>.<signature>`. */
export function planToken(secret: string, studyId: number, plan: Plan, now = Date.now()): string {
  const expires = now + DEPLOY_TOKEN_MINUTES * 60_000;
  return `${expires}.${hmacHex(secret, `deploy|${studyId}|${expires}|${plan.fingerprint}`)}`;
}

/** Whether a token confirms this plan: signed for it, and not expired. */
export function confirms(secret: string, studyId: number, plan: Plan, token: string, now = Date.now()): boolean {
  const [expires, signature] = token.split(".");
  if (!expires || !signature || !/^\d+$/.test(expires) || Number(expires) < now) return false;
  return sameText(signature, hmacHex(secret, `deploy|${studyId}|${expires}|${plan.fingerprint}`));
}

/** A plan as the API gives it: with a token unless it has errors. */
export function publicPlan(secret: string, studyId: number, plan: Plan): DeploymentPlan {
  const shown = { ...plan } as Partial<Plan>;
  delete shown.fingerprint;
  delete shown.onlyActive;
  return { ...(shown as DeploymentPlan), token: plan.errors.length > 0 ? null : planToken(secret, studyId, plan) };
}
