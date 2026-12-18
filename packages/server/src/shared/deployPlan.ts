import {
  DEFAULT_NEW_UNITS_MESSAGE,
  DEPLOY_TOKEN_MINUTES,
  designErrors,
  deployIssue,
  own,
  redirectSettings,
  splitIssues,
  undeclaredFields,
  fieldTypeMisfits,
  type DeployIssue,
  type DeploymentChanges,
  type DeploymentPlan,
  type DeploymentWrite,
} from "@annotinder/contracts";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { designVersions, studies } from "../db/schema/index.js";
import { hmacHex, sameText, sha256Hex } from "./crypto.js";
import { stableJson } from "./stableJson.js";
import { assignmentChecks } from "./deployChecks.js";
import { appliedSetup, distributionIssues, setupChanges, type Setup } from "./distribution.js";
import { deploymentRow, designChangeWarnings } from "./deployments.js";
import { designVersionItems, designVersionUnits, itemsValid } from "./designVersions.js";
import { HttpError } from "./http.js";
import { anyUnitChanges, draftFingerprint, unitChanges, versionScope } from "./units.js";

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

/** What a plan is made from: the request, the design version to deploy, the study's settings, its deployment, and the Coders setup it applies. */
interface PlanInputs {
  studyId: number;
  body: DeploymentWrite;
  version: typeof designVersions.$inferSelect;
  study: Pick<typeof studies.$inferSelect, "reopenMinutes" | "redirectUrls" | "kind">;
  /** The current deployment; undefined before the first deploy. */
  previous: Awaited<ReturnType<typeof deploymentRow>>;
  /** The Coders setup it deploys: the draft, or the deployed one (`distribution: false`). */
  applied: Setup;
  /** The Coders page is set up (a distribution was saved), or the deployed setup is kept. */
  setUp: boolean;
}

/** Loads what a plan is made from (404 for an unknown design version). */
async function planInputs(db: Db, studyId: number, body: DeploymentWrite): Promise<PlanInputs> {
  const [version] = await db
    .select()
    .from(designVersions)
    .where(and(eq(designVersions.studyId, studyId), eq(designVersions.id, body.designVersionId)));
  if (!version) throw new HttpError(404, "Design version not found");
  const [study] = await db
    .select({
      reopenMinutes: studies.reopenMinutes,
      redirectUrls: studies.redirectUrls,
      kind: studies.kind,
    })
    .from(studies)
    .where(eq(studies.id, studyId));
  if (!study) throw new HttpError(404, "Study not found");
  const previous = await deploymentRow(db, studyId);
  // The draft Coders setup (`distribution`, always on the first deploy), or the deployed one
  const { setUp, ...applied } = await appliedSetup(db, studyId, previous, body.distribution);
  return { studyId, body, version, study, previous, applied, setUp };
}

/** What a deploy is for and changes: the plan as the API shows it, before its token. */
type PlanBody = Omit<Plan, "fingerprint" | "onlyActive">;

/** Plans a deploy (`body`) of a study: its checks, what it changes, and a fingerprint of all it depends on. */
export async function planDeployment(db: Db, studyId: number, body: DeploymentWrite): Promise<Plan> {
  const inputs = await planInputs(db, studyId, body);
  const { version, study, previous } = inputs;
  const issues = await planChecks(db, inputs);
  const changes = await planChanges(db, inputs);
  const { errors, warnings } = splitIssues(issues);
  const plan: PlanBody = {
    designVersionId: version.id,
    errors,
    warnings,
    firstDeploy: !previous,
    changes,
    reopenMinutes: study.reopenMinutes,
    newUnitsMessage: newUnitsMessageOf(inputs),
  };
  const fingerprint = await planFingerprint(db, inputs, plan);
  const onlyActive = !!previous && !changes.design && changes.units === null && !changes.distribution;
  return { ...plan, fingerprint, onlyActive };
}

/**
 * The checks that can refuse a deploy and the warnings it gives. Drafts
 * may be saved with issues; coders only ever get a valid design version,
 * whose unit fields are declared
 * (docs/architecture.md §8.4).
 */
async function planChecks(
  db: Db,
  { studyId, body, version, study, previous, applied, setUp }: PlanInputs,
): Promise<DeployIssue[]> {
  const items = designVersionItems(version);
  const { distribution } = applied;
  // The participant id it deploys, which the design's variables mustn't take
  const { participantParam } = applied.setup;
  const designIssues = designErrors(items, { kind: study.kind, participantParam });
  if (designIssues.length > 0 || !itemsValid(items, { kind: study.kind, participantParam }))
    return [deployIssue("design_invalid", { issues: designIssues })];
  const { fields } = designVersionUnits(version);
  const undeclared = undeclaredFields(items, fields);
  if (undeclared.length > 0) return [deployIssue("undeclared_fields", { fields: undeclared })];

  const issues = fieldTypeMisfits(items, fields).map((misfit) => deployIssue("field_type_unfit", misfit));
  // The units it runs: the drafts (`units`, and always the first time), or the deployed ones.
  const live = !body.units && !!previous;
  // Who gets which units: the distribution, and the columns with a role (docs/architecture.md §6)
  issues.push(...distributionIssues(distribution, study.kind, setUp));
  const who = { kind: study.kind, participantParam, distribution, redirectUrls: study.redirectUrls };
  issues.push(...(await assignmentChecks(db, studyId, items, who, live)));
  if (previous) issues.push(...(await designChangeWarnings(db, studyId, previous.designVersionId, version.id)));
  // Panel return links are deployment settings: say which ones are missing
  for (const setting of redirectSettings(items))
    if (!own(study.redirectUrls, setting)) issues.push(deployIssue("redirect_unset", { setting }));
  return issues;
}

/** What a deploy changes: the design version, the units (the drafts, or fields the design starts using), the Coders setup. */
async function planChanges(db: Db, { studyId, body, version, previous, applied }: PlanInputs) {
  const scope = await versionScope(db, studyId, designVersionItems(version), body.units, previous?.designVersionId);
  const units = scope ? await unitChanges(db, studyId, scope) : null;
  const changes: DeploymentChanges = {
    design: previous?.designVersionId !== version.id,
    units: units !== null && (!previous || anyUnitChanges(units)) ? units : null,
    distribution: setupChanges(previous, applied),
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
  { studyId, body, version, previous, applied }: PlanInputs,
  plan: PlanBody,
): Promise<string> {
  return sha256Hex(
    stableJson({
      plan,
      studyId,
      deployed: previous ? { version: previous.version, active: previous.active } : null,
      revision: version.revision,
      active: body.active,
      applyDistribution: body.distribution,
      // The Coders setup deploying applies (which units coders get, who can join, the participant id, the most
      // coders), which the checks read too
      setup: applied,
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
