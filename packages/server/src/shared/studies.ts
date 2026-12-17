import type { ParticipantParam, StudyKind, StudyResponse } from "@annotinder/contracts";
import { eq } from "drizzle-orm";
import type { Server } from "../context.js";
import type { Db } from "../db/index.js";
import { studies } from "../db/schema/index.js";
import { HttpError } from "./http.js";
import { removeResultsExports } from "./resultsExport.js";

export type StudyRow = typeof studies.$inferSelect;

/** A study for its researchers. */
export function toStudyResponse(row: StudyRow): StudyResponse {
  return {
    id: row.id,
    publicId: row.publicId,
    name: row.name,
    archived: row.archived,
    kind: row.kind,
    maxCoders: row.maxCoders,
    participantParam: row.participantParam,
    selfSignUp: row.selfSignUp,
    contactEmail: row.contactEmail,
    groupBalance: row.groupBalance,
    created: row.created,
    reopenMinutes: row.reopenMinutes,
    finishMinutes: row.finishMinutes,
    finishBy: row.finishBy,
    redirectUrls: row.redirectUrls ?? {},
    suspendedAt: row.suspendedAt,
    origin: row.origin,
    security: { stepUp: row.stepUp, secondFactor: row.secondFactor },
  };
}

/** Who a study's coders are (contracts studyKind.ts), a crowd's participant id, and the most coders. */
export interface WhoCodes {
  kind: StudyKind;
  participantParam: ParticipantParam | null;
  maxCoders: number | null;
}

/** Who a study's coders are (`WhoCodes`). 404 for a study that doesn't exist. */
export async function whoCodes(db: Db, studyId: number): Promise<WhoCodes> {
  const [study] = await db
    .select({ kind: studies.kind, participantParam: studies.participantParam, maxCoders: studies.maxCoders })
    .from(studies)
    .where(eq(studies.id, studyId));
  if (!study) throw new HttpError(404, "Study not found");
  return study;
}

/**
 * After a study's rows are deleted: what the server still holds of it
 * outside the database goes too. Its runtime stops serving coders, and its
 * stored results exports are removed, so a download link handed out before
 * stops working.
 */
export async function forgetDeletedStudy(server: Server, studyId: number): Promise<void> {
  server.deployments.drop(studyId);
  await removeResultsExports(server.files, studyId);
}
