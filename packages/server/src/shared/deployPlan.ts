import {
  DEFAULT_NEW_UNITS_MESSAGE,
  DEPLOY_TOKEN_MINUTES,
  deployErrors,
  deployIssue,
  inviteKind,
  inviteOf,
  own,
  redirectSettings,
  sessionItem,
  splitIssues,
  undeclaredFields,
  type DeployIssue,
  type DeploymentChanges,
  type DeploymentPlan,
  type DeploymentWrite,
} from "@annotinder/contracts";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { coders, designVersions, studies } from "../db/schema/index.js";
import { studyCoderKind } from "./coderKind.js";
import { hmacHex, sameText, sha256Hex } from "./crypto.js";
import { assignmentChecks } from "./deployChecks.js";
import { deploymentRow, designChangeWarnings } from "./deployments.js";
import { designVersionItems, designVersionUnits, itemsValid } from "./designVersions.js";
import { HttpError } from "./http.js";
import { linkCount } from "./links.js";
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

/** Stable JSON: keys sorted. */
const stable = (value: unknown): string =>
  JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );

export async function planDeployment(db: Db, studyId: number, body: DeploymentWrite): Promise<Plan> {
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
  const items = designVersionItems(version);
  const issues: DeployIssue[] = [];
  let links = 0;
  let firstDeploy: Plan["firstDeploy"] = null;

  // Drafts may be saved with issues; coders only ever get a valid design version, with who codes chosen:
  // for the study's kind of coders, once its first deploy fixed it.
  const coderKind = await studyCoderKind(db, studyId);
  const designIssues = deployErrors(items, coderKind);
  const undeclared = undeclaredFields(items, designVersionUnits(version).fields);
  if (designIssues.length > 0 || !itemsValid(items, coderKind))
    issues.push(deployIssue("design_invalid", { issues: designIssues }));
  // The unit fields it uses must be declared (docs/architecture.md §8.4)
  else if (undeclared.length > 0) issues.push(deployIssue("undeclared_fields", { fields: undeclared }));
  else {
    // The units it runs: the drafts (`units`, and always the first time), or the deployed ones.
    const live = !body.units && !!previous;
    // Who gets which units: the columns with a role (docs/architecture.md §6)
    issues.push(...(await assignmentChecks(db, studyId, items, live)));
    // Links follow the design's coder unit assignment (docs/architecture.md §7).
    const count = await linkCount(db, studyId, items, live);
    links = count.links;
    if (count.issue) issues.push(count.issue);
    if (previous) issues.push(...(await designChangeWarnings(db, studyId, previous.designVersionId, version.id)));
    // Panel return links are deployment settings: say which ones are missing
    for (const setting of redirectSettings(items))
      if (!own(study?.redirectUrls, setting)) issues.push(deployIssue("redirect_unset", { setting }));
    if (!previous) {
      // The first deploy fixes who codes; a crowd's deletes the expert coders made before
      const kind = inviteKind(inviteOf(sessionItem(items))!);
      const experts =
        kind === "crowd" ? await db.$count(coders, and(eq(coders.studyId, studyId), eq(coders.kind, "expert"))) : 0;
      firstDeploy = { coderKind: kind, expertCodersDeleted: experts };
    }
  }

  const units = !previous || body.units ? await unitChanges(db, studyId) : null;
  const changes: DeploymentChanges = {
    design: previous?.designVersionId !== version.id,
    units: units !== null && (!previous || anyUnitChanges(units)) ? units : null,
  };
  const newUnitsMessage =
    body.newUnitsMessage !== undefined
      ? body.newUnitsMessage
      : previous
        ? previous.newUnitsMessage
        : DEFAULT_NEW_UNITS_MESSAGE;
  const { errors, warnings } = splitIssues(issues);
  const plan = {
    designVersionId: version.id,
    errors,
    warnings,
    links,
    firstDeploy,
    changes,
    reopenMinutes: study?.reopenMinutes ?? null,
    newUnitsMessage,
  };
  const fingerprint = sha256Hex(
    stable({
      plan,
      studyId,
      deployed: previous ? { version: previous.version, active: previous.active } : null,
      revision: version.revision,
      active: body.active,
      // The draft units and sets matter when they are deployed
      draft: body.units || !previous ? await draftFingerprint(db, studyId) : null,
    }),
  );
  const onlyActive = !!previous && !changes.design && changes.units === null;
  return { ...plan, fingerprint, onlyActive };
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
