import { SIGNS_IN, type Limits } from "@annotinder/contracts";
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { coders, studies, units as unitsTable } from "../db/schema/index.js";
import { effectiveLimits, getSettings, usage } from "./accounts.js";
import { HttpError } from "./http.js";
import { codersInEffect } from "./studies.js";

// Limits (docs/accounts.md): a study's owner's plan says how much the study may
// hold; the server's settings how large one unit or answer may be. Checked
// when something is added; nothing is removed when limits shrink.

/** The limits of a study's owner (no owner: none), and the owner's id. */
export async function studyLimits(db: Db, studyId: number): Promise<{ ownerId: number | null; limits: Limits }> {
  const [study] = await db.select({ ownerId: studies.ownerId }).from(studies).where(eq(studies.id, studyId));
  if (!study?.ownerId) return { ownerId: null, limits: {} };
  return { ownerId: study.ownerId, limits: await effectiveLimits(db, study.ownerId) };
}

const limitReached = (message: string) => new HttpError(403, message, "limit_reached");

function size(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return bytes >= 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${bytes} bytes`;
}

/** Refuses an upload that adds `added` units past the study's or its owner's limits, or a unit larger than the server allows. */
export async function checkUnitUpload(
  db: Db,
  studyId: number,
  units: { externalId: string; data: unknown }[],
  added: number,
): Promise<void> {
  const { unitBytes } = await getSettings(db);
  for (const unit of units) {
    const bytes = Buffer.byteLength(JSON.stringify(unit.data));
    if (bytes > unitBytes) {
      throw new HttpError(
        413,
        `Unit '${unit.externalId}' takes ${size(bytes)}; a unit can take at most ${size(unitBytes)} on this server`,
        "unit_too_large",
      );
    }
  }
  if (added === 0) return;
  const { ownerId, limits } = await studyLimits(db, studyId);
  if (limits.unitsPerStudy != null) {
    const n = await db.$count(unitsTable, and(eq(unitsTable.studyId, studyId), eq(unitsTable.inDraft, true)));
    if (n + added > limits.unitsPerStudy)
      throw limitReached(`A study can have at most ${limits.unitsPerStudy} units (this one has ${n})`);
  }
  if (limits.units != null && ownerId !== null) {
    const { units } = await usage(db, ownerId);
    if (units + added > limits.units)
      throw limitReached(
        `The study's owner can have at most ${limits.units} units in all their studies (now ${units})`,
      );
  }
}

/**
 * Refuses `added` new coders past the study's limits: its owner's plan (on
 * all its coders, and on its team's), and the study's own most coders
 * (the Coders setup in effect, `codersInEffect`: of a team, its coders who
 * sign in; of a crowd, all). `code`:
 * `limit_reached` for the researchers, with what the limit is; `study_full`
 * for someone who opens the link.
 */
export async function checkNewCoders(
  db: Db,
  studyId: number,
  { added, code }: { added: number; code: "limit_reached" | "study_full" },
): Promise<void> {
  const { limits } = await studyLimits(db, studyId);
  // The most coders in effect: the deployed one, or the draft before the first deploy
  const study = await codersInEffect(db, studyId);
  const refuse = (most: number, what: string, has: number) =>
    code === "study_full"
      ? new HttpError(403, "This study doesn't take new coders any more", "study_full")
      : limitReached(`A study can have at most ${most} ${what} (this one has ${has})`);
  const all = await db.$count(coders, eq(coders.studyId, studyId));
  if (limits.codersPerStudy != null && all + added > limits.codersPerStudy)
    throw refuse(limits.codersPerStudy, "coders", all);
  if (study.kind !== "team") {
    if (study.maxCoders != null && all + added > study.maxCoders) throw refuse(study.maxCoders, "coders", all);
    return;
  }
  const team = await db.$count(coders, and(eq(coders.studyId, studyId), inArray(coders.joinedBy, [...SIGNS_IN])));
  for (const most of [limits.signInCodersPerStudy, study.maxCoders])
    if (most != null && team + added > most) throw refuse(most, "coders who sign in", team);
}

/** Refuses an answer larger than the server allows. */
export function checkAnswerSize(name: string, value: unknown, answerBytes: number): void {
  const bytes = Buffer.byteLength(JSON.stringify(value));
  if (bytes > answerBytes)
    throw new HttpError(
      413,
      `The answer to '${name}' takes ${size(bytes)}; at most ${size(answerBytes)}`,
      "answer_too_large",
    );
}
