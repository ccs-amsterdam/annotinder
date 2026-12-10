import { Hono } from "hono";
import { checkCoderKindChange } from "../shared/coderKind.js";
import { ConfirmDeletionSchema, StudyWriteSchema } from "@annotinder/contracts";
import { and, eq } from "drizzle-orm";
import { studies } from "../db/schema/index.js";
import type { Server, Env } from "../context.js";
import { checkScope, requireSensitive, requireStudyUser } from "./auth.js";
import { forgetDeletedStudy, toStudyResponse } from "../shared/studies.js";
import { HttpError } from "../shared/http.js";
import { parseJson } from "../shared/request.js";
import { securityLog } from "../shared/securityLog.js";
import { recordedAddress } from "../shared/clientAddress.js";
import { noteChange } from "../shared/studyChanges.js";

export function study(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  app.get("/study/:studyId", requireStudyUser(server, "READ"), async (c) => {
    const [row] = await db
      .select()
      .from(studies)
      .where(eq(studies.id, c.get("studyId")));
    return c.json(toStudyResponse(row!));
  });

  app.put("/study/:studyId", requireStudyUser(server, "ADMIN"), async (c) => {
    const body = await parseJson(c, StudyWriteSchema);

    const { name, archived, reopenMinutes, redirectUrls, coderSignup, coderKind, crowd, noUnits } = body;
    // Where coders go at the end, with their $session values (who they are), and who may code: as deploying, for an API key
    if (redirectUrls || coderSignup || coderKind || crowd) checkScope(c.get("researcher"), "studies:deploy");
    const studyId = c.get("studyId");
    if (coderKind) await checkCoderKindChange(db, studyId, coderKind);
    const [row] = await db
      .update(studies)
      // Left out: kept
      .set({
        name,
        ...(archived !== undefined ? { archived } : {}),
        ...(reopenMinutes !== undefined ? { reopenMinutes } : {}),
        ...(redirectUrls ? { redirectUrls } : {}),
        ...(coderSignup ? { coderSignup } : {}),
        ...(coderKind ? { coderKind } : {}),
        ...(crowd ? { crowd } : {}),
        ...(noUnits !== undefined ? { noUnits } : {}),
      })
      .where(eq(studies.id, studyId))
      .returning();
    const fields = Object.entries({
      name,
      archived,
      reopenMinutes,
      redirectUrls,
      coderSignup,
      coderKind,
      crowd,
      noUnits,
    }).filter(([, v]) => v !== undefined);
    noteChange(c, "settings_changed", { fields: fields.map(([field]) => field) });
    // The runtime reads whether sessions stay open, the redirect URLs, who codes and sign-up with the deployment.
    await server.deployments.bumpRevision(c.get("studyId"));
    return c.json(toStudyResponse(row!));
  });

  // Deleting the study cascades to all of its rows (src/db/schema). It can't be undone, so it
  // is sensitive and the request carries the study's name, typed by whoever deletes it.
  app.delete("/study/:studyId", requireStudyUser(server, "ADMIN"), requireSensitive(server), async (c) => {
    const studyId = c.get("studyId");
    const { confirm } = await parseJson(c, ConfirmDeletionSchema);
    const named = and(eq(studies.id, studyId), eq(studies.name, confirm.trim()));
    const [deleted] = await db.delete(studies).where(named).returning({ name: studies.name });
    if (!deleted) throw new HttpError(400, "Type the study's name to confirm", "confirmation_mismatch");
    await forgetDeletedStudy(server, studyId);
    const address = recordedAddress(c, server.trustProxy);
    await securityLog(db, c.get("researcher").userId, "study_deleted", { studyId, name: deleted.name }, address);
    return c.body(null, 204);
  });

  return app;
}
