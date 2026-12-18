import type { CodersSetup, ParticipantParam, StudyContact, StudyKind, StudyResponse } from "@annotinder/contracts";
import { and, eq, or } from "drizzle-orm";
import type { Server } from "../context.js";
import type { Db } from "../db/index.js";
import { deployments, roles, studies, users } from "../db/schema/index.js";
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
    contactUserId: row.contactUserId,
    showContact: row.showContact,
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

/** A new study's creator: its ADMIN and contact person. */
export async function addCreator(db: Db, studyId: number, userId: number): Promise<void> {
  await db.insert(roles).values({ role: "ADMIN", studyId, userId });
  await db.update(studies).set({ contactUserId: userId }).where(eq(studies.id, studyId));
}

/**
 * The study's contact person as its coders see them (docs/coder-identity.md
 * §2): a team's always (its coders see its researchers when they join), a
 * crowd's where it shows them (`show_contact`). Null: not shown, or none.
 */
export async function studyContact(db: Db, studyId: number): Promise<StudyContact | null> {
  const [found] = await db
    .select({ name: users.name, email: users.email })
    .from(studies)
    .innerJoin(users, eq(users.id, studies.contactUserId))
    .where(and(eq(studies.id, studyId), or(eq(studies.kind, "team"), eq(studies.showContact, true))));
  return found ?? null;
}

/** Who a study's coders are (contracts studyKind.ts), a crowd's participant id, and the most coders. */
export interface WhoCodes {
  kind: StudyKind;
  participantParam: ParticipantParam | null;
  maxCoders: number | null;
}

/**
 * Who a study's coders are (`WhoCodes`), by the draft Coders setup: for
 * the design editor and what it checks (coders and links go by
 * `codersInEffect`). 404 for a study that doesn't exist.
 */
export async function whoCodes(db: Db, studyId: number): Promise<WhoCodes> {
  const [study] = await db
    .select({ kind: studies.kind, participantParam: studies.participantParam, maxCoders: studies.maxCoders })
    .from(studies)
    .where(eq(studies.id, studyId));
  if (!study) throw new HttpError(404, "Study not found");
  return study;
}

/**
 * Who a study's coders are and the Coders setup in effect, for coders and
 * links: the deployed one (contracts `DeploymentResponse.setup`), or the
 * draft before the first deploy (so the most coders counts as the
 * researchers add coders to a study not deployed yet). 404 for a study
 * that doesn't exist.
 */
export async function codersInEffect(db: Db, studyId: number): Promise<{ kind: StudyKind } & CodersSetup> {
  const [study] = await db
    .select({
      kind: studies.kind,
      deployed: deployments.studyId,
      maxCoders: studies.maxCoders,
      participantParam: studies.participantParam,
      selfSignUp: studies.selfSignUp,
      liveMaxCoders: deployments.maxCoders,
      liveParticipantParam: deployments.participantParam,
      liveSelfSignUp: deployments.selfSignUp,
    })
    .from(studies)
    .leftJoin(deployments, eq(deployments.studyId, studies.id))
    .where(eq(studies.id, studyId));
  if (!study) throw new HttpError(404, "Study not found");
  const { kind, maxCoders, participantParam, selfSignUp } = study;
  if (study.deployed === null) return { kind, maxCoders, participantParam, selfSignUp };
  return {
    kind,
    maxCoders: study.liveMaxCoders,
    participantParam: study.liveParticipantParam,
    selfSignUp: study.liveSelfSignUp,
  };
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
