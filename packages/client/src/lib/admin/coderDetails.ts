import type { CoderDeletion } from "@annotinder/contracts";
import type { ExportedCoder } from "./rawExport";
import { readStoredJson, writeStored } from "../utils/browserStorage";

// Coders' details in the data download (docs/coder-identity.md, "Results"):
// files name coders by id, with their pseudo-ID. Their name, email address
// and participant id (personal data) go along only as the researcher
// chooses, one by one, without a default: include or leave out, and a
// participant id also as its hash (SHA-256 of the id as stored, hex), so it
// can still be matched with the panel's.

/** A coder's detail the download asks about (`urlDetails`: their details from the link that are personal data). */
export type CoderDetail = "name" | "email" | "participantId" | "urlDetails";
export type DetailChoice = "include" | "hash" | "leave";
export type CoderDetailChoices = Partial<Record<CoderDetail, DetailChoice>>;

/** What can be chosen per detail: no hash for names or email addresses (they are easy to guess). */
export const DETAIL_CHOICES: Record<CoderDetail, DetailChoice[]> = {
  name: ["include", "leave"],
  email: ["include", "leave"],
  participantId: ["include", "hash", "leave"],
  urlDetails: ["include", "leave"],
};

export const DETAIL_LABELS: Record<CoderDetail, string> = {
  name: "Name",
  email: "Email address",
  participantId: "Participant id",
  urlDetails: "Personal details from the link",
};

export const CHOICE_LABELS: Record<DetailChoice, string> = { include: "Include", hash: "Hash", leave: "Leave out" };

const DETAILS: CoderDetail[] = ["name", "email", "participantId", "urlDetails"];

/**
 * The details the study's coders have (the export has them only for who may
 * see them); `sessions`: the address a session signed in with is an email
 * address too.
 */
export function detailsOf(
  coders: readonly Pick<ExportedCoder, "name" | "email" | "participantId" | "personalUrlDetails">[],
  deletions: readonly Omit<CoderDeletion, "id">[] = [],
  sessions: readonly { email?: string | null }[] = [],
): CoderDetail[] {
  const other: Record<CoderDetail, boolean> = {
    name: false,
    email: sessions.some((s) => s.email),
    participantId: deletions.some((x) => x.participantId),
    urlDetails: coders.some((c) => Object.keys(c.personalUrlDetails ?? {}).length > 0),
  };
  return DETAILS.filter((d) => (d !== "urlDetails" && coders.some((c) => c[d])) || other[d]);
}

/** Whether each of these details has a choice (the Download button waits for it). */
export const allChosen = (details: readonly CoderDetail[], choices: CoderDetailChoices) =>
  details.every((d) => choices[d] !== undefined && DETAIL_CHOICES[d].includes(choices[d]));

/** The SHA-256 of a text (UTF-8) as hexadecimal. */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The hashes of the participant ids in the export (coders' and the deletion log's), by id. */
export async function participantHashes(
  coders: readonly ExportedCoder[],
  deletions: readonly Omit<CoderDeletion, "id">[],
): Promise<Map<string, string>> {
  const ids = new Set([...coders, ...deletions].flatMap((c) => (c.participantId ? [c.participantId] : [])));
  return new Map(await Promise.all([...ids].map(async (id) => [id, await sha256Hex(id)] as const)));
}

const storageKey = (studyId: number) => `annotinder.download.coderDetails.${studyId}`;

/** The choices last made for this study in this browser (none if it can't remember). */
export function rememberedChoices(studyId: number): CoderDetailChoices {
  const stored = readStoredJson(storageKey(studyId));
  return stored && typeof stored === "object" ? (stored as CoderDetailChoices) : {};
}

/** Remembers the choices for this study in this browser, where it can. */
export function rememberChoices(studyId: number, choices: CoderDetailChoices): void {
  writeStored(storageKey(studyId), JSON.stringify(choices));
}
