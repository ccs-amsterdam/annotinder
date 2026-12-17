import { Hono } from "hono";
import {
  ConfirmDeletionSchema,
  StudyUpdateSchema,
  lowersSecurity,
  type StudyKind,
  type StudyWrite,
} from "@annotinder/contracts";
import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { roles, studies } from "../db/schema/index.js";
import type { Server, Env } from "../context.js";
import { checkScope, checkSensitive, requireStudySensitive, requireStudyUser, studySecurity } from "./auth.js";
import { crowdSelfSignUp, teamParticipantId } from "./study.js";
import { forgetDeletedStudy, toStudyResponse, type StudyRow } from "../shared/studies.js";
import { HttpError } from "../shared/http.js";
import { parseJson } from "../shared/request.js";
import { securityLog } from "../shared/securityLog.js";
import { recordedAddress } from "../shared/clientAddress.js";
import { noteChange } from "../shared/studyChanges.js";
import { deleteStudies } from "../shared/accounts.js";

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
    const body = await parseJson(c, StudyUpdateSchema);
    // Where coders go at the end, with their $session values (who they are), a crowd's participant id and
    // who may join a team: as deploying, for an API key
    if (body.redirectUrls || body.participantParam !== undefined || body.selfSignUp !== undefined)
      checkScope(c.get("researcher"), "studies:deploy");
    const studyId = c.get("studyId");
    const [before] = await db.select().from(studies).where(eq(studies.id, studyId));
    if (before?.kind === "team" && body.participantParam) throw teamParticipantId();
    if (before?.kind === "crowd" && body.selfSignUp) throw crowdSelfSignUp();
    if (body.contactUserId !== undefined) await checkContact(db, studyId, body.contactUserId);
    // Turning the study's security down is sensitive, under the security it has (turning it up isn't)
    const current = await studySecurity(db, studyId);
    if (body.security && lowersSecurity(current, body.security))
      await checkSensitive(server, c.get("researcher"), db, current);
    const [row] = await db
      .update(studies)
      .set(settingsOf(body, before?.kind))
      .where(eq(studies.id, studyId))
      .returning();
    const fields = Object.entries(body).filter(([, v]) => v !== undefined);
    noteChange(c, "settings_changed", { fields: fields.map(([field]) => field) });
    // The runtime reads whether sessions stay open and the redirect URLs with the deployment.
    await server.deployments.bumpRevision(studyId);
    // Coders whose time to finish changed find out at once (a coder whose time was up may go on)
    if (before && timeLimitsChanged(before, row!))
      server.coderEvents.send(studyId, { type: "access", change: "time_limits" });
    return c.json(toStudyResponse(row!));
  });

  // Deleting the study cascades to all of its rows (src/db/schema). It can't be undone, so it
  // is sensitive and the request carries the study's name, typed by whoever deletes it.
  app.delete("/study/:studyId", requireStudyUser(server, "ADMIN"), requireStudySensitive(server), async (c) => {
    const studyId = c.get("studyId");
    const { confirm } = await parseJson(c, ConfirmDeletionSchema);
    const named = and(eq(studies.id, studyId), eq(studies.name, confirm.trim()))!;
    const [deleted] = await db.transaction((tx) => deleteStudies(tx, named));
    if (!deleted) throw new HttpError(400, "Type the study's name to confirm", "confirmation_mismatch");
    await forgetDeletedStudy(server, studyId);
    const address = recordedAddress(c, server.trustProxy);
    await securityLog(db, c.get("researcher").userId, "study_deleted", { studyId, name: deleted.name }, address);
    return c.body(null, 204);
  });

  return app;
}

/** The study's settings to save (left out: kept); a team has no participant id, a crowd no self sign-up. */
function settingsOf(body: StudyWrite, kind: StudyKind | undefined) {
  const {
    name,
    archived,
    reopenMinutes,
    finishMinutes,
    finishBy,
    redirectUrls,
    maxCoders,
    participantParam,
    selfSignUp,
    contactUserId,
    showContact,
    groupBalance,
    security,
  } = body;
  return {
    name,
    ...(archived !== undefined ? { archived } : {}),
    ...(reopenMinutes !== undefined ? { reopenMinutes } : {}),
    ...(finishMinutes !== undefined ? { finishMinutes } : {}),
    ...(finishBy !== undefined ? { finishBy } : {}),
    ...(redirectUrls ? { redirectUrls } : {}),
    ...(maxCoders !== undefined ? { maxCoders } : {}),
    ...(participantParam !== undefined && kind === "crowd" ? { participantParam } : {}),
    ...(selfSignUp !== undefined && kind === "team" ? { selfSignUp } : {}),
    ...(contactUserId !== undefined ? { contactUserId } : {}),
    ...(showContact !== undefined ? { showContact } : {}),
    ...(groupBalance !== undefined ? { groupBalance } : {}),
    ...(security ?? {}),
  };
}

/** The contact person must have a role of their own in the study (400 `contact_without_role`). */
async function checkContact(db: Db, studyId: number, userId: number): Promise<void> {
  const role = and(eq(roles.studyId, studyId), eq(roles.userId, userId), isNull(roles.emailDomain));
  if ((await db.$count(roles, role)) === 0)
    throw new HttpError(400, "The contact person needs a role in the study", "contact_without_role");
}

/** Whether a study's time to finish changed (contracts `TimeToFinish`). */
function timeLimitsChanged(before: StudyRow, after: StudyRow): boolean {
  return before.finishMinutes !== after.finishMinutes || before.finishBy?.getTime() !== after.finishBy?.getTime();
}
