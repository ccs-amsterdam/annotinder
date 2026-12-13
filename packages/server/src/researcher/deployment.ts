import { Hono, type Context } from "hono";
import { DeploymentWriteSchema, deployIssuesText, type DeploymentResponse } from "@annotinder/contracts";
import type { Server, Env } from "../context.js";
import { lockUnits } from "../db/locks.js";
import { requireStudyUser } from "./auth.js";
import { deploymentVersions, getDeployment, pendingChanges, putDeployment } from "../shared/deployments.js";
import { confirms, planDeployment, publicPlan } from "../shared/deployPlan.js";
import { HttpError } from "../shared/http.js";
import { ensureLinks } from "../shared/links.js";
import { parseJson } from "../shared/request.js";
import { noteChange } from "../shared/studyChanges.js";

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

  // A dry run: what deploying this would do, with a token that confirms it (issue #22)
  app.post("/study/:studyId/deployment/check", requireStudyUser(server, "READ", "studies:read"), async (c) => {
    const body = await parseJson(c, DeploymentWriteSchema);
    const studyId = c.get("studyId");
    return c.json(publicPlan(server.secret, studyId, await planDeployment(db, studyId, body)));
  });

  app.put("/study/:studyId/deployment", requireStudyUser(server, "ADMIN", "studies:deploy"), async (c) => {
    const body = await parseJson(c, DeploymentWriteSchema);
    const studyId = c.get("studyId");
    const researcher = c.get("researcher");
    const before = await getDeployment(db, studyId);
    const result = await db.transaction(async (tx) => {
      // Planned and deployed with the units as they are: no upload in between
      await lockUnits(tx, studyId, "write");
      const plan = await planDeployment(tx, studyId, body);
      if (plan.errors.length > 0)
        throw new HttpError(400, deployIssuesText(plan.errors), "deploy_invalid", undefined, {
          deployIssues: plan.errors,
        });
      if (body.confirm !== undefined) {
        // Deploy what the dry run showed, or say what it would do now
        if (!confirms(server.secret, studyId, plan, body.confirm))
          throw new HttpError(
            409,
            "What this deploy does changed since the dry run (or its token expired): check the new plan and confirm again",
            "deploy_changed",
            undefined,
            { plan: publicPlan(server.secret, studyId, plan) },
          );
      } else if (researcher.via === "mcp" && !plan.onlyActive) {
        // An assistant deploys what the researcher saw: a dry run first
        throw new HttpError(
          400,
          "Deploying through MCP needs a dry run's token (confirm): run the dry run, show the researcher what it does, and deploy with its token once they agree",
          "confirm_required",
        );
      }
      const deployment = await putDeployment(tx, studyId, body, {
        userId: researcher.userId,
        via: researcher.via,
        keyId: researcher.keyId ?? null,
      });
      await ensureLinks(tx, studyId);
      return { ...deployment, ...(plan.warnings.length > 0 ? { warnings: plan.warnings } : {}) };
    });
    await server.deployments.bumpRevision(studyId);
    noteDeployment(c, before, result);
    tellCoders(server, studyId, before, result);
    return c.json(result);
  });

  return app;
}

/**
 * What a deploy changed for the coding screens that are open
 * (shared/coderEvents.ts): a new version (with its units, and the coders
 * it blocked or moved), else a pause or a resume.
 */
function tellCoders(server: Server, studyId: number, before: DeploymentResponse | null, after: DeploymentResponse) {
  if (!before || before.version !== after.version) server.coderEvents.send(studyId, { type: "deployed" });
  else if (before.active !== after.active)
    server.coderEvents.send(studyId, { type: "access", change: after.active ? "resumed" : "paused" });
}

/** What a deploy did, for the study's history: a new version, a pause, a resume, or other settings. */
function noteDeployment(c: Context<Env>, before: DeploymentResponse | null, after: DeploymentResponse): void {
  const details = { version: after.version, designVersionId: after.designVersionId };
  if (!before || before.version !== after.version) noteChange(c, "deployed", details);
  else if (before.active !== after.active) noteChange(c, after.active ? "resumed" : "paused", details);
  else noteChange(c, "deployment_changed", details);
}
