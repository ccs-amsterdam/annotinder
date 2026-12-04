import { z } from "zod";
import { IdSchema } from "./common.js";
import { deployIssue, type DeployIssue } from "./deployIssues.js";
import { CoderKindSchema, isEmail, type Invite } from "./design/session.js";
import { ListQuerySchema, QueryFlagSchema, SearchListQuerySchema } from "./paging.js";
import { DeletionRequestSchema, DisplayChangeSchema, SessionEndSchema } from "./session.js";
import { VariableValueSchema } from "./variableValue.js";

/**
 * A coder's session with a progress summary, for `GET /sessions`. A coder
 * annotates through a link; distinct from a "study user" (see study.ts).
 */
export const CoderProgressSchema = z.object({
  id: IdSchema,
  email: z.string().email().optional(),
  /** The coder's id (`$session.coder`): random, says nothing about the person (docs/coder-identity.md §2). */
  coder: z.string(),
  /** The link the coder came in through. */
  linkId: IdSchema,
  linkLabel: z.string(),
  /** When the coder was created (first opened the link). */
  started: z.coerce.date(),
  /** Their latest answer; null if they haven't answered anything yet. */
  lastActive: z.coerce.date().nullable(),
  /** Live answers (unit-level variable values). */
  answers: z.number().int().nonnegative(),
  /** Per unit loop of the live design version (in design order): the units this coder finished in it. */
  finished: z.array(
    z.object({
      /** The loop's id. */
      loop: z.string(),
      /** How the loop is called (`loopTitle`): its label, or else its id. */
      title: z.string(),
      units: z.number().int().nonnegative(),
    }),
  ),
  /**
   * Deployed test units (`test_set`: overlap, gold, practice;
   * docs/architecture.md §6.2) the coder finished, of how many (empty
   * before the coder reached a loop).
   */
  testUnits: z.partialRecord(
    z.enum(["overlap", "gold", "practice"]),
    z.object({ done: z.number().int().nonnegative(), total: z.number().int().nonnegative() }),
  ),
  /** Coder-level values: answers outside unit loops, and drawn random conditions (experiments). */
  variables: z.record(z.string(), VariableValueSchema),
  /** Set if the coder's session ended at an `end` item (screened out or complete), or they quit. */
  ended: SessionEndSchema.nullable(),
  /** The session's values (`$session.<name>`): its coder id, URL parameters and linked random conditions. */
  session: z.record(z.string(), z.string()),
  /** Set if the coder asked for their answers to be deleted (until the researcher deletes their data). */
  deletionRequest: DeletionRequestSchema.nullable(),
  /** How their screen looked, and when it changed (keys, width class, theme; docs/client.md §4 "Display"). */
  display: z.array(DisplayChangeSchema),
});
export type CoderProgress = z.infer<typeof CoderProgressSchema>;

/**
 * The query of `GET /study/:studyId/sessions` (newest first): a page of the
 * sessions whose coder `q` finds (by pseudonym or coder id, a number also by
 * session id; for who may see coders' details also by name, email address
 * or participant id), only those with a deletion request (`requested`), or
 * only those signed in with an email address the caller is shown (`signedIn`).
 */
export const SessionsQuerySchema = SearchListQuerySchema.extend({
  requested: QueryFlagSchema,
  signedIn: QueryFlagSchema,
});
export type SessionsQuery = z.infer<typeof SessionsQuerySchema>;

// The study's coders (docs/coder-identity.md §2): expert coders, made by the
// researchers, and a crowd's coders, made when a session starts. A coder is
// known by a random id (`coder`, local to the study, never changed), which
// says nothing about the person, and has a pseudonym. What does say
// something (an expert coder's name and email address, a crowd's
// participant id) is personal data: shown only to who may see it
// (`listCoders` with `details`).

/** How long a coder id is: 8 characters of `CODER_ID_ALPHABET`. */
export const CODER_ID_LENGTH = 8;
/** The characters of a coder id: lower case letters and digits without look-alikes (no 0, 1, l, o). */
export const CODER_ID_ALPHABET = "23456789abcdefghijkmnpqrstuvwxyz";

/** The longest name of an expert coder, and the longest pseudonym. */
export const MAX_CODER_NAME = 64;

/**
 * Why a text can't be an expert coder's name (or a pseudonym), or null if it
 * can: 1 to 64 characters, no spaces at its ends, no control characters, and
 * no `;` or `#` (a CSV's `coder_set` cells name coders, and use them as
 * separators).
 */
export function coderNameProblem(name: string): string | null {
  if (name.length === 0) return "A name can't be empty";
  if (name.length > MAX_CODER_NAME) return `A name has at most ${MAX_CODER_NAME} characters`;
  if (name.trim() !== name) return "A name has no spaces at its ends";
  if (/\p{Cc}/u.test(name)) return "A name has no control characters (tabs, line breaks)";
  if (/[;#]/.test(name)) return "A name has no ; or #";
  return null;
}

/** An expert coder's name, or a pseudonym (`coderNameProblem`). */
export const CoderNameSchema = z.string().superRefine((name, ctx) => {
  const problem = coderNameProblem(name);
  if (problem) ctx.addIssue({ code: "custom", message: problem });
});

/** A coder's email address, to sign in with. */
export const CoderEmailSchema = z.string().max(254).refine(isEmail, "Not an email address");

/**
 * The names given more than once, ignoring case (each once, as first
 * repeated): among `names` themselves, or against the names `existing` has.
 */
export function duplicateCoders(names: readonly string[], existing: readonly string[] = []): string[] {
  const seen = new Set(existing.map((name) => name.toLowerCase()));
  const twice = new Map<string, string>();
  for (const name of names) {
    const key = name.toLowerCase();
    if (seen.has(key) && !twice.has(key)) twice.set(key, name);
    seen.add(key);
  }
  return [...twice.values()];
}

/** The ids that aren't one of the expert coders' (matched as written), each once. */
export function unknownCoders(ids: readonly string[], experts: readonly string[]): string[] {
  const known = new Set(experts);
  return [...new Set(ids)].filter((id) => !known.has(id));
}

/** Coders in a message: at most ten, then how many more. */
export function listedCoders(names: readonly string[]): string {
  const shown = names.slice(0, 10).join(", ");
  return names.length > 10 ? `${shown} and ${names.length - 10} more` : shown;
}

/** How much of a text a shortened form keeps (`maskedText`): its first and last characters, and an address's domain. */
export interface MaskOptions {
  first: number;
  last: number;
  domain: boolean;
}

/**
 * A shortened form of a name or an email address, e.g. `k***s@uni.nl`:
 * the first and last characters (of an address: of the part before the @),
 * `***` between, and the domain if kept.
 */
export function maskedText(text: string, { first, last, domain }: MaskOptions): string {
  const at = isEmail(text) ? text.lastIndexOf("@") : -1;
  const local = at < 0 ? text : text.slice(0, at);
  const head = local.slice(0, Math.max(0, first));
  const tail = last > 0 ? local.slice(Math.max(head.length, local.length - last)) : "";
  return `${head}***${tail}${at >= 0 && domain ? text.slice(at) : ""}`;
}

/** The name an email address gives an expert coder: `k***@uni.nl`. */
export const nameOfEmail = (email: string) => maskedText(email, { first: 1, last: 0, domain: true });

/**
 * `wanted` made unique among `taken` (lower case), with a number:
 * `k***@uni.nl`, `k***@uni.nl 2`, ... Adds the result to `taken`.
 */
export function uniqueName(wanted: string, taken: Set<string>): string {
  let name = wanted;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${wanted} ${n}`;
  taken.add(name.toLowerCase());
  return name;
}

/**
 * How researchers see a coder (`[id] [name | email | participant id |
 * pseudonym]`): the first of name, email address and participant id the
 * coder has (where the researcher may see them), else the pseudonym.
 */
export function coderLabel(c: Pick<CoderResponse, "pseudonym" | "name" | "email" | "participantId">): string {
  return c.name || c.email || c.participantId || c.pseudonym;
}

/**
 * What the invitation asks of the expert coders who have units (the
 * `coder_set` about to be deployed), as deploy issues (`coders`: their
 * coder ids, for those that are coders of the study). Where coders sign in
 * (`link: "login"`), each needs an email address: an error. Where coders
 * pick their name (`pick_name`), the names are shown to anyone with the
 * link: a warning if they look like email addresses (not shortened ones).
 */
export function coderInviteChecks(
  invite: Invite,
  assigned: readonly { coder: string; known: boolean; name: string; email: string | null }[],
): DeployIssue[] {
  if (invite.mode !== "coders") return [];
  const issues: DeployIssue[] = [];
  const ids = (cs: typeof assigned) => cs.flatMap((c) => (c.known ? [c.coder] : []));
  const noEmail = assigned.filter((c) => !c.email);
  if (invite.link === "login" && noEmail.length > 0)
    issues.push(deployIssue("coders_without_email", { count: noEmail.length }, { coders: ids(noEmail) }));
  const addresses = assigned.filter((c) => isEmail(c.name) && !c.name.includes("*"));
  if (invite.link === "pick_name" && addresses.length > 0)
    issues.push(deployIssue("coder_names_like_email", { count: addresses.length }, { coders: ids(addresses) }));
  return issues;
}

/**
 * A coder of the study (`GET /study/:studyId/coders`), with their units.
 * Expert coders: `assigned`, the units of their set in the deployed
 * `coder_set`, and `assignedDraft`, in the draft's (`draftDiffers`: not the
 * same units; deploying the units applies the draft); `remaining`: the
 * deployed ones they haven't answered. A crowd's coders have no units of
 * their own: null. `done`: the units their sessions answered. `name`,
 * `email`, `emailVerifiedAt` and `participantId` (personal data) only with
 * `details`.
 */
export const CoderResponseSchema = z.object({
  /** The coder's id: random, local to the study, never changed (`$session.coder`, the results' `coder`). */
  coder: z.string(),
  kind: CoderKindSchema,
  /** A readable id ("fast blue heron"), unique in the study; the researchers can change it. Not personal data. */
  pseudonym: z.string(),
  /** An expert coder's name (with `details`). */
  name: z.string().nullable().optional(),
  /** The address an expert coder signs in with, if the researchers gave one (with `details`). */
  email: z.string().nullable().optional(),
  /** When the coder first signed in with that address where the study requires sign-in; null: not confirmed (with `details`). */
  emailVerifiedAt: z.coerce.date().nullable().optional(),
  /** A crowd's participant id from the link (`participantParam`), if any (with `details`). */
  participantId: z.string().nullable().optional(),
  created: z.coerce.date(),
  assigned: z.number().int().nonnegative().nullable(),
  assignedDraft: z.number().int().nonnegative().nullable(),
  draftDiffers: z.boolean(),
  done: z.number().int().nonnegative(),
  remaining: z.number().int().nonnegative().nullable(),
  /** How many sessions they started. */
  sessions: z.number().int().nonnegative(),
  /** Their latest answer; null if they haven't answered anything yet. */
  lastActive: z.coerce.date().nullable(),
});
export type CoderResponse = z.infer<typeof CoderResponseSchema>;

/**
 * Units no expert coder has (test units aside): of the deployed units
 * (`live`; null before the first deploy), e.g. after a coder was deleted,
 * and of the draft.
 */
export const UnassignedUnitsSchema = z.object({
  live: z.number().int().nonnegative().nullable(),
  draft: z.number().int().nonnegative(),
});
export type UnassignedUnits = z.infer<typeof UnassignedUnitsSchema>;

/**
 * `GET /study/:studyId/coders`: a page of the coders (in the order they
 * were made: `created`, then `coder`; `next`: the last one's id, the
 * `after` of the next page), and the units no expert coder has.
 */
export const CoderListSchema = z.object({
  coders: z.array(CoderResponseSchema),
  next: z.string().optional(),
  unassigned: UnassignedUnitsSchema,
});
export type CoderList = z.infer<typeof CoderListSchema>;

/**
 * The query of `GET /study/:studyId/coders`: a page (`after`: the id of the
 * last coder of the page before), optionally one kind of coder, and
 * `details=true` for their names, email addresses and participant ids (only
 * for who may see personal data: else 403).
 */
export const CodersQuerySchema = z.object({
  after: z.string().min(1).optional(),
  limit: ListQuerySchema.shape.limit,
  kind: CoderKindSchema.optional(),
  details: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});

/** The most expert coders one request creates. */
export const MAX_CODERS_PER_REQUEST = 5000;

/** Body of `POST /study/:studyId/coders`: expert coders to create, by name, each with an email address or without. */
export const CodersCreateSchema = z.object({
  coders: z
    .array(z.object({ name: CoderNameSchema, email: CoderEmailSchema.optional() }))
    .min(1)
    .max(MAX_CODERS_PER_REQUEST),
});
export type CodersCreate = z.infer<typeof CodersCreateSchema>;

/** Response of `POST /study/:studyId/coders`: the coders created, with their ids and details, in the order given. */
export const CodersCreatedSchema = z.object({ coders: z.array(CoderResponseSchema) });
export type CodersCreated = z.infer<typeof CodersCreatedSchema>;

/**
 * Body of `PATCH /study/:studyId/coders/:coder`: an expert coder's name or
 * email address (null: none), or any coder's pseudonym. At least one.
 */
export const CoderPatchSchema = z
  .object({
    name: CoderNameSchema.optional(),
    email: CoderEmailSchema.nullable().optional(),
    pseudonym: CoderNameSchema.optional(),
  })
  .refine((p) => p.name !== undefined || p.email !== undefined || p.pseudonym !== undefined, {
    message: "Give a name, an email address or a pseudonym",
  });
export type CoderPatch = z.infer<typeof CoderPatchSchema>;

/**
 * What the deletion log keeps of a deleted coder's participant id: the id
 * itself, or only its hash (`participantIdHash`).
 */
export const ParticipantIdsKeptSchema = z.enum(["keep", "hash"]);
export type ParticipantIdsKept = z.infer<typeof ParticipantIdsKeptSchema>;

/**
 * Body for `POST /study/:studyId/coders/delete`: which coders to delete, by
 * session id or coder id (either or both; at least one). Deletes the
 * sessions and all their answers, also reset ones, for good. By coder id
 * the coder goes too: their row, every session, and their units in the
 * draft and the deployed `coder_set`. `participantIds`: what the deletion
 * log keeps of their participant ids; required when one of them has one
 * (400 `participant_ids_choice`).
 */
export const DeleteCodersSchema = z
  .object({
    sessionIds: z.array(z.number().int().positive()).optional(),
    coders: z.array(z.string().min(1)).optional(),
    participantIds: ParticipantIdsKeptSchema.optional(),
  })
  .refine((d) => (d.sessionIds?.length ?? 0) + (d.coders?.length ?? 0) > 0, {
    message: "Name at least one session id or coder id",
  });
export type DeleteCoders = z.infer<typeof DeleteCodersSchema>;

/** Response of `POST /study/:studyId/coders/delete`: the sessions deleted, how many answers they had, and the coders (ids) that are gone. */
export const DeleteCodersResponseSchema = z.object({
  sessionIds: z.array(z.number().int().positive()),
  answers: z.number().int().nonnegative(),
  coders: z.array(z.string()),
});
export type DeleteCodersResponse = z.infer<typeof DeleteCodersResponseSchema>;

/**
 * A deleted coder's session, from the study's deletion log (`GET
 * /study/:studyId/coders/deletions`). Kept after the data is gone, so
 * researchers can delete the same coder from results they downloaded
 * earlier (by `coder`), and pass the participant ids on to the panel: the
 * id itself or only its hash, as the researcher chose when deleting.
 */
export const CoderDeletionSchema = z.object({
  /** The log entry's id (a page's `next`). */
  id: IdSchema,
  sessionId: z.number().int().positive(),
  coder: z.string().nullable(),
  /** The coder's participant id, where the researcher kept it. */
  participantId: z.string().nullable(),
  /** Where only that was kept: the participant id's hash (`participantIdHash`: SHA-256 of the id exactly as stored, hexadecimal). */
  participantIdHash: z.string().nullable(),
  /** When the coder asked for it, if they did. */
  requestedAt: z.coerce.date().nullable(),
  deletedAt: z.coerce.date(),
  /** The researcher who deleted it. */
  deletedBy: z.string().nullable(),
  /** How many answer rows were deleted. */
  answers: z.number().int().nonnegative(),
});
export type CoderDeletion = z.infer<typeof CoderDeletionSchema>;

/**
 * The query of the deletion log (newest first): a page, of only the entries
 * that kept a participant id as it is (`kept`; none for who may not see
 * coders' details).
 */
export const CoderDeletionsQuerySchema = ListQuerySchema.extend({ kept: QueryFlagSchema });
export type CoderDeletionsQuery = z.infer<typeof CoderDeletionsQuerySchema>;

/** The most participant ids one search of the deletion log takes. */
export const MAX_DELETION_SEARCH = 10_000;

/** Body of `POST /study/:studyId/coders/deletions/search`: participant ids, as the panel has them. */
export const DeletionSearchSchema = z.object({
  participantIds: z.array(z.string().trim().min(1).max(256)).min(1).max(MAX_DELETION_SEARCH),
});
export type DeletionSearch = z.infer<typeof DeletionSearchSchema>;

/**
 * Response of the deletion log's search: the participant ids given that
 * were deleted (found by the id kept, or by its hash), and when; and the
 * ones not found.
 */
export const DeletionSearchResponseSchema = z.object({
  found: z.array(z.object({ participantId: z.string(), coder: z.string().nullable(), deletedAt: z.coerce.date() })),
  notFound: z.array(z.string()),
});
export type DeletionSearchResponse = z.infer<typeof DeletionSearchResponseSchema>;

/**
 * A link (docs/coder-identity.md §3). Links are generated from the
 * deployed design version's who codes: a link per coder, a link
 * per set of a crowd's column, or one link (docs/architecture.md §7). Their
 * settings are the design's; the researcher can revoke a link, reopen it,
 * or give it a new secret.
 */
export const LinkResponseSchema = z.object({
  /** What the link is for: its values, or "Open link". */
  label: z.string(),
  /** The most sessions it starts (a crowd's most coders, per link), from the deployed design. */
  maxUses: z.number().int().positive().optional(),
  id: IdSchema,
  studyId: IdSchema,
  /** Opaque secret used to build the link URL; not the same as a coder session token. */
  secret: z.string(),
  /** Number of coders created from this link so far. */
  uses: z.number().int().nonnegative(),
  created: z.coerce.date(),
  /**
   * Set once revoked (`POST /links/:id/revoke`): no new coders. Coders who
   * already started keep working. A link can only be deleted while unused.
   */
  revokedAt: z.coerce.date().nullable(),
  /** The values this link carries: a link per coder, its coder's id (`$session.coder`). */
  params: z.record(z.string(), z.string()),
  /**
   * Set when the deployed design version no longer makes this link (e.g. its set
   * was removed): no new coders ("This link is no longer active"). Cleared
   * if the link is part of the design again.
   */
  retiredAt: z.coerce.date().nullable(),
});
export type LinkResponse = z.infer<typeof LinkResponseSchema>;

/**
 * `GET /study/:studyId/coders/units`: per coder id, the units their
 * sessions answered (`coded`: they stay with the coder when redistributing
 * or moving units), and the ones they were sent but didn't answer (`served`:
 * prefetched, or on their screen now).
 */
export const CoderUnitsSchema = z.object({
  coders: z.array(z.object({ coder: z.string(), coded: z.array(IdSchema), served: z.array(IdSchema) })),
});
export type CoderUnits = z.infer<typeof CoderUnitsSchema>;
