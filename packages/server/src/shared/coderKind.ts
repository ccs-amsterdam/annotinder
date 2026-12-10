import { studyInvite, type CoderKind, type Invite } from "@annotinder/contracts";
import { and, eq } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { coders, deployments, studies } from "../db/schema/index.js";
import { removeCoders } from "./coderDeletion.js";
import { HttpError } from "./http.js";

// Who codes in a study, expert coders or a crowd (docs/architecture.md
// §6.1): the study's setting (`studies.coder_kind`, with a crowd's settings
// in `studies.crowd`), chosen on the Coders page and fixed by the first
// deploy.

/** Who codes in a study: its kind of coders (null: not chosen yet) and its invitation. 404 for a study that doesn't exist. */
export async function studyWho(
  db: Db,
  studyId: number,
): Promise<{ coderKind: CoderKind | null; invite: Invite | null }> {
  const [study] = await db
    .select({ coderKind: studies.coderKind, crowd: studies.crowd })
    .from(studies)
    .where(eq(studies.id, studyId));
  if (!study) throw new HttpError(404, "Study not found");
  return { coderKind: study.coderKind, invite: studyInvite(study.coderKind, study.crowd) };
}

/** The kind of coders of a study; null while not chosen. 404 for a study that doesn't exist. */
export async function studyCoderKind(db: Db, studyId: number): Promise<CoderKind | null> {
  return (await studyWho(db, studyId)).coderKind;
}

/** The invitation of a study (`studyInvite`); null while who codes isn't chosen. */
export async function studyInviteOf(db: Db, studyId: number): Promise<Invite | null> {
  return (await studyWho(db, studyId)).invite;
}

/** Choosing who codes: refused once the study was deployed with the other kind (409 `coder_kind_fixed`). */
export async function checkCoderKindChange(db: Db, studyId: number, kind: CoderKind): Promise<void> {
  const current = await studyCoderKind(db, studyId);
  if (current === kind || current === null) return;
  if ((await db.$count(deployments, eq(deployments.studyId, studyId))) > 0)
    throw new HttpError(409, "Who codes can't change after the study's first deploy", "coder_kind_fixed");
}

/** A study's first deploy with a crowd: the expert coders made before aren't used, and are deleted (with their email addresses and their units in `coder_set`). */
export async function deleteUnusedExperts(db: Db, studyId: number): Promise<void> {
  if ((await studyCoderKind(db, studyId)) !== "crowd") return;
  const experts = await db
    .select({ coder: coders.coder })
    .from(coders)
    .where(and(eq(coders.studyId, studyId), eq(coders.kind, "expert")));
  await removeCoders(
    db,
    studyId,
    experts.map((c) => c.coder),
  );
}

/** The invitation coders get now: the study's, once it is deployed (null before). */
export async function deployedInvite(db: Db, studyId: number): Promise<Invite | null> {
  if ((await db.$count(deployments, eq(deployments.studyId, studyId))) === 0) return null;
  return studyInviteOf(db, studyId);
}
