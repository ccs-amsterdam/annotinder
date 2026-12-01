import { Hono } from "hono";
import {
  DeploymentWriteSchema,
  deployErrors,
  deployIssue,
  deployIssuesText,
  own,
  redirectSettings,
  splitIssues,
  undeclaredFields,
  type DeployIssue,
} from "@annotinder/contracts";
import type { Context } from "hono";
import { designVersionItems, designVersionUnits, itemsValid } from "../shared/designVersions.js";
import { and, eq } from "drizzle-orm";
import { deployments, designVersions, studies } from "../db/schema/index.js";
import type { Server, Env } from "../context.js";
import { requireStudyUser } from "./auth.js";
import { deploymentVersions, getDeployment, pendingChanges, putDeployment } from "../shared/deployments.js";
import { checkLinkCount, syncLinks } from "../shared/links.js";
import { assignmentChecks } from "../shared/deployChecks.js";
import { parseJson } from "../shared/request.js";
import { studyCoderKind } from "../shared/coderKind.js";

/** A deploy refused for its errors: 400 `deploy_invalid`, with them as `deployIssues`. */
const refused = (c: Context<Env>, errors: DeployIssue[]) =>
  c.json({ error: deployIssuesText(errors), code: "deploy_invalid", deployIssues: errors }, 400);

export function deployment(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  app.get("/study/:studyId/deployment", requireStudyUser(server, "READ"), async (c) =>
    c.json(await getDeployment(db, c.get("studyId"))),
  );
  app.get("/study/:studyId/deployment/pending", requireStudyUser(server, "READ"), async (c) =>
    c.json(await pendingChanges(db, c.get("studyId"))),
  );
  app.get("/study/:studyId/deployment/versions", requireStudyUser(server, "READ"), async (c) =>
    c.json(await deploymentVersions(db, c.get("studyId"))),
  );

  app.put("/study/:studyId/deployment", requireStudyUser(server, "ADMIN", "studies:deploy"), async (c) => {
    const body = await parseJson(c, DeploymentWriteSchema);

    const studyId = c.get("studyId");
    const [version] = await db
      .select()
      .from(designVersions)
      .where(and(eq(designVersions.studyId, studyId), eq(designVersions.id, body.designVersionId)));
    if (!version) return c.json({ error: "Design version not found" }, 404);
    const items = designVersionItems(version);
    const fields = designVersionUnits(version).fields;
    // Drafts may be saved with issues; coders only ever get a valid design version, with who codes chosen:
    // for the study's kind of coders, once its first deploy fixed it.
    const coderKind = await studyCoderKind(db, studyId);
    const designIssues = deployErrors(items, coderKind);
    if (designIssues.length > 0 || !itemsValid(items, coderKind))
      return refused(c, [deployIssue("design_invalid", { issues: designIssues })]);
    // The unit fields it uses must be declared (docs/architecture.md §8.4)
    const undeclared = undeclaredFields(items, fields);
    if (undeclared.length > 0) return refused(c, [deployIssue("undeclared_fields", { fields: undeclared })]);
    // The units it runs: the drafts (`units`, and always the first time), or the deployed ones.
    const deployed = (await db.$count(deployments, eq(deployments.studyId, studyId))) > 0;
    const live = !body.units && deployed;
    // Who gets which units: the columns with a role (docs/plans/unit-sets.md)
    const checks = splitIssues(await assignmentChecks(db, studyId, items, live));
    if (checks.errors.length > 0) return refused(c, checks.errors);
    // Links follow the design's coder unit assignment (docs/architecture.md §7).
    await checkLinkCount(db, studyId, items, body.confirmLinks ?? false, live);
    const result = await db.transaction(async (tx) => {
      const deployment = await putDeployment(tx, studyId, body);
      const [study] = await tx
        .select({ redirectUrls: studies.redirectUrls })
        .from(studies)
        .where(eq(studies.id, studyId));
      // Panel return links are deployment settings: say which ones are missing
      const unset = redirectSettings(items).filter((name) => !own(study?.redirectUrls, name));
      const warnings = [
        ...(deployment.warnings ?? []),
        ...checks.warnings,
        ...unset.map((setting) => deployIssue("redirect_unset", { setting })),
      ];
      return { ...deployment, links: await syncLinks(tx, studyId), ...(warnings.length > 0 ? { warnings } : {}) };
    });
    await server.deployments.bumpRevision(studyId);
    return c.json(result);
  });

  return app;
}
