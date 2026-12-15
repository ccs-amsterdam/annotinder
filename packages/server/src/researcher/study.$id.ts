import { Hono } from "hono";
import { deployedJoin, putJoin } from "../shared/join.js";
import { ConfirmDeletionSchema, StudyWriteSchema, lowersSecurity } from "@annotinder/contracts";
import { and, eq } from "drizzle-orm";
import { studies } from "../db/schema/index.js";
import type { Server, Env } from "../context.js";
import { checkScope, checkSensitive, requireStudySensitive, requireStudyUser, studySecurity } from "./auth.js";
import { forgetDeletedStudy, toStudyResponse, type StudyRow } from "../shared/studies.js";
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
    return c.json(toStudyResponse(row!, await deployedJoin(db, row!.id)));
  });

  app.put("/study/:studyId", requireStudyUser(server, "ADMIN"), async (c) => {
    const body = await parseJson(c, StudyWriteSchema);

    const {
      name,
      archived,
      reopenMinutes,
      finishMinutes,
      finishBy,
      redirectUrls,
      join,
      existingCoders,
      blockMessage,
      security,
    } = body;
    // Where coders go at the end, with their $session values (who they are), and how coders join: as deploying, for an API key
    if (redirectUrls || join) checkScope(c.get("researcher"), "studies:deploy");
    const studyId = c.get("studyId");
    const [before] = await db.select().from(studies).where(eq(studies.id, studyId));
    // Turning the study's security down is sensitive, under the security it has (turning it up isn't)
    const current = await studySecurity(db, studyId);
    if (security && lowersSecurity(current, security)) await checkSensitive(server, c.get("researcher"), db, current);
    const row = await db.transaction(async (tx) => {
      // The draft way of joining: deploying applies it
      if (join) await putJoin(tx, studyId, join, existingCoders, blockMessage);
      const [updated] = await tx
        .update(studies)
        // Left out: kept
        .set({
          name,
          ...(archived !== undefined ? { archived } : {}),
          ...(reopenMinutes !== undefined ? { reopenMinutes } : {}),
          ...(finishMinutes !== undefined ? { finishMinutes } : {}),
          ...(finishBy !== undefined ? { finishBy } : {}),
          ...(redirectUrls ? { redirectUrls } : {}),
          ...(security ?? {}),
        })
        .where(eq(studies.id, studyId))
        .returning();
      return updated!;
    });
    const fields = Object.entries({
      name,
      archived,
      reopenMinutes,
      finishMinutes,
      finishBy,
      redirectUrls,
      join,
      security,
    }).filter(([, v]) => v !== undefined);
    noteChange(c, "settings_changed", { fields: fields.map(([field]) => field) });
    // The runtime reads whether sessions stay open and the redirect URLs with the deployment.
    await server.deployments.bumpRevision(studyId);
    // Coders whose time to finish changed find out at once (a coder whose time was up may go on)
    if (before && timeLimitsChanged(before, row))
      server.coderEvents.send(studyId, { type: "access", change: "time_limits" });
    return c.json(toStudyResponse(row, await deployedJoin(db, studyId)));
  });

  // Deleting the study cascades to all of its rows (src/db/schema). It can't be undone, so it
  // is sensitive and the request carries the study's name, typed by whoever deletes it.
  app.delete("/study/:studyId", requireStudyUser(server, "ADMIN"), requireStudySensitive(server), async (c) => {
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

/** Whether a study's time to finish changed (contracts `TimeToFinish`). */
function timeLimitsChanged(before: StudyRow, after: StudyRow): boolean {
  return before.finishMinutes !== after.finishMinutes || before.finishBy?.getTime() !== after.finishBy?.getTime();
}
