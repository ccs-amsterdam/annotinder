import { z } from "zod";
import { IdSchema } from "./common.js";
import { deployIssue, type DeployIssue } from "./deployIssues.js";
import { isEmail } from "./design/session.js";
import { TestSetTypeSchema } from "./sets.js";
import { JoinedBySchema } from "./studyKind.js";
import { ListQuerySchema, QueryFlagSchema, SearchListQuerySchema } from "./paging.js";
import { CoderAccessSchema, DeletionRequestSchema, DisplayChangeSchema, SessionEndSchema } from "./session.js";
import { VariableValueSchema } from "./variableValue.js";

/** How an experiment's condition was assigned: `link` (the link's URL parameter set it) or `drawn`. */
export const ConditionSourceSchema = z.enum(["link", "drawn"]);
export type ConditionSource = z.infer<typeof ConditionSourceSchema>;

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
  /** A researcher of the study coded on its link anyway (docs/coder-identity.md §5): to leave out of the results. */
  researcher: z.boolean(),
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
   * Deployed test units (`test_set`: overlap, check, practice;
   * docs/architecture.md §6.2) the coder finished, of how many (empty
   * before the coder reached a loop).
   */
  testUnits: z.partialRecord(
    TestSetTypeSchema,
    z.object({ done: z.number().int().nonnegative(), total: z.number().int().nonnegative() }),
  ),
  /** Coder-level values: answers outside unit loops, and experiments' conditions. */
  variables: z.record(z.string(), VariableValueSchema),
  /** How each experiment's condition was assigned: from the link's URL parameter, or drawn. */
  conditionSources: z.record(z.string(), ConditionSourceSchema),
  /** How the session's coder came in (contracts studyKind.ts). */
  joinedBy: JoinedBySchema,
  /** The session's coder is blocked: they can't continue. */
  blocked: z.boolean(),
  /** Where the session's coder stands with this session (`CoderAccess`). */
  access: CoderAccessSchema,
  /** Set if the coder's session ended at an `end` item (screened out or complete), or they quit. */
  ended: SessionEndSchema.nullable(),
  /** When the session was first completed; it stays when the coder reopens it (answers after it were made then). */
  firstCompleted: z.coerce.date().nullable(),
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
 * sessions whose coder `q` finds (by pseudo-ID or coder id, a number also by
 * session id; for who may see coders' details also by name, email address
 * or participant id), only those with a deletion request (`requested`), or
 * only those signed in with an email address the caller is shown (`signedIn`),
 * or only the sessions of one coder (`coder`, their id).
 */
export const SessionsQuerySchema = SearchListQuerySchema.extend({
  requested: QueryFlagSchema,
  signedIn: QueryFlagSchema,
  coder: z.string().min(1).max(64).optional(),
});
export type SessionsQuery = z.infer<typeof SessionsQuerySchema>;

// The study's coders (docs/coder-identity.md §2): a team's are made by the
// researchers (by email address), a crowd's when someone opens the link
// (`joinedBy`). A coder is
// known by a random id (`coder`, local to the study, never changed), which
// says nothing about the person, and has a pseudo-ID: what researchers see
// and download, unique in the study (a crowd's link's participant id where
// there is one and the study doesn't mark it personal data, else three
// random words), which they can change. What does say something (a
// signed-in coder's name and email address, a participant id or coder
// details from the link marked personal data) is personal data: shown only
// to who may see it (`listCoders` with `details`, which also lists every
// participant id).

/** How long a coder id is: 8 characters of `CODER_ID_ALPHABET`. */
export const CODER_ID_LENGTH = 8;
/** The characters of a coder id: lower case letters and digits without look-alikes (no 0, 1, l, o). */
export const CODER_ID_ALPHABET = "23456789abcdefghijkmnpqrstuvwxyz";

/** The longest name of a coder, and the longest pseudo-ID. */
export const MAX_CODER_NAME = 64;

/**
 * Why a text can't be a coder's name (or a pseudo-ID), or null if it
 * can: 1 to 64 characters, no spaces at its ends, no control characters, and
 * no `;` or `#`.
 */
export function coderNameProblem(name: string): string | null {
  if (name.length === 0) return "A name can't be empty";
  if (name.length > MAX_CODER_NAME) return `A name has at most ${MAX_CODER_NAME} characters`;
  if (name.trim() !== name) return "A name has no spaces at its ends";
  if (/\p{Cc}/u.test(name)) return "A name has no control characters (tabs, line breaks)";
  if (/[;#]/.test(name)) return "A name has no ; or #";
  return null;
}

/** A coder's name, or a pseudo-ID (`coderNameProblem`). */
export const CoderNameSchema = z.string().superRefine((name, ctx) => {
  const problem = coderNameProblem(name);
  if (problem) ctx.addIssue({ code: "custom", message: problem });
});

/** A coder's email address, to sign in with. */
export const CoderEmailSchema = z.string().max(254).refine(isEmail, "Not an email address");

/**
 * The values given more than once, ignoring case (each once, as first
 * repeated): among `values` themselves, or against the ones `existing` has
 * (e.g. email addresses).
 */
export function duplicateCoders(values: readonly string[], existing: readonly string[] = []): string[] {
  const seen = new Set(existing.map((value) => value.toLowerCase()));
  const twice = new Map<string, string>();
  for (const value of values) {
    const key = value.toLowerCase();
    if (seen.has(key) && !twice.has(key)) twice.set(key, value);
    seen.add(key);
  }
  return [...twice.values()];
}

/** The ids that aren't one of the coders with a set (matched as written), each once. */
export function unknownCoders(ids: readonly string[], coders: readonly string[]): string[] {
  const known = new Set(coders);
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

/**
 * A coder's name from the name their login gives (OIDC), or null
 * when it gives none that can be one: control characters, `;` and `#`
 * become spaces, spaces are collapsed, and it is cut to the longest name.
 */
export function nameOfLogin(name: string | null | undefined): string | null {
  const fit = (name ?? "")
    .replace(/[\p{Cc};#]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_CODER_NAME)
    .trim();
  return fit === "" ? null : fit;
}

/**
 * How researchers see a coder (`[id] [name | email | participant id |
 * pseudo-ID]`): the first of name, email address and participant id the
 * coder has (where the researcher may see them), else the pseudo-ID.
 */
export function coderLabel(c: Pick<CoderResponse, "pseudoId" | "name" | "email" | "participantId">): string {
  return c.name || c.email || c.participantId || c.pseudoId;
}

/**
 * How a team's coder is linked to a login (docs/coder-identity.md §2):
 * `registered`, to an account (they sign in with it); `address`, to the
 * invitation of their email address (their first sign-in with that
 * address links their account); `none`, to nothing (they join with a
 * claim link).
 */
export const CoderAccountSchema = z.enum(["registered", "address", "none"]);
export type CoderAccount = z.infer<typeof CoderAccountSchema>;

/**
 * What coders with units of their own (the `coder_set` about to be
 * deployed) need, as deploy issues (`coders`: their coder ids): they sign
 * in, so a coder linked to no login (`linked: false`; undefined: not
 * known to the caller) can code only once they used their claim link (a
 * warning).
 */
export function coderSetChecks(assigned: readonly { coder: string; linked?: boolean }[]): DeployIssue[] {
  const unlinked = assigned.filter((c) => c.linked === false).map((c) => c.coder);
  if (unlinked.length === 0) return [];
  return [deployIssue("coders_without_account", { count: unlinked.length }, { coders: unlinked })];
}

/**
 * A coder of the study (`GET /study/:studyId/coders`), with their units.
 * Coders who sign in: `assigned`, the units of their set in the deployed
 * `coder_set`, and `assignedDraft`, in the draft's (`draftDiffers`: not the
 * same units; deploying the units applies the draft); `remaining`: the
 * deployed ones they haven't answered. Coders who joined by the link have
 * no units of their own: null. `done`: the units their sessions answered. `name`,
 * `email`, `emailVerifiedAt`, `participantId` and personal `urlDetails`
 * (personal data) only with `details`.
 */
export const CoderResponseSchema = z.object({
  /** The coder's id: random, local to the study, never changed (`$session.coder`, the results' `coder`). */
  coder: z.string(),
  /** How they came in (contracts studyKind.ts): never changed. */
  joinedBy: JoinedBySchema,
  /** Set when the researchers blocked the coder: they can't continue (their answers stay). */
  blockedAt: z.coerce.date().nullable(),
  /** What a blocked coder is told, as the researchers wrote it (null: `DEFAULT_BLOCK_MESSAGE`). */
  blockMessage: z.string().nullable(),
  /** Where the coder stands (`CoderAccess`), by their latest session. */
  access: CoderAccessSchema,
  /**
   * What researchers see and download: unique in the study (ignoring case),
   * the link's participant id where it has one (and it fits a name), else
   * three random words ("fast blue heron"). The researchers can change it.
   */
  pseudoId: z.string(),
  /** A signed-in coder's name (with `details`). */
  name: z.string().nullable().optional(),
  /** A team's coder's email address, as the researchers know them (with `details`). */
  email: z.string().nullable().optional(),
  /** When a team's coder first signed in as this coder; null: not yet, since the address was set (with `details`). */
  emailVerifiedAt: z.coerce.date().nullable().optional(),
  /** How a team's coder is linked to a login (`CoderAccount`; with `details`; null: a crowd's coder). */
  account: CoderAccountSchema.nullable().optional(),
  /** The participant id from the link (`participantParam`), if any (with `details`). */
  participantId: z.string().nullable().optional(),
  created: z.coerce.date(),
  assigned: z.number().int().nonnegative().nullable(),
  assignedDraft: z.number().int().nonnegative().nullable(),
  draftDiffers: z.boolean(),
  done: z.number().int().nonnegative(),
  remaining: z.number().int().nonnegative().nullable(),
  /** Their own most units per part where units are divided automatically (null: the study's `unitsPerCoder.max`). */
  maxUnits: z.number().int().positive().nullable(),
  /** How many sessions they started. */
  sessions: z.number().int().nonnegative(),
  /** A crowd's coder's groups (group set -> group, contracts groups.ts), by their latest session; empty before their first unit block. */
  groups: z.record(z.string(), z.string()),
  /** Their latest answer; null if they haven't answered anything yet. */
  lastActive: z.coerce.date().nullable(),
  /** When they were last there: their latest answer, or the start of their latest session if later (null: no session). */
  lastSession: z.coerce.date().nullable(),
  /**
   * A crowd's coder's details from the link (the Study entry's URL
   * parameters marked a coder detail), by name: those marked personal data
   * only with `details`.
   */
  urlDetails: z.record(z.string(), z.string()),
  /** They have the coding screen open now: a live updates stream of theirs is open. */
  codingNow: z.boolean(),
});
export type CoderResponse = z.infer<typeof CoderResponseSchema>;

/**
 * Units in no coder's set (test units aside): of the deployed units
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
 * `after` of the next page), and the units in no coder's set.
 */
export const CoderListSchema = z.object({
  coders: z.array(CoderResponseSchema),
  next: z.string().optional(),
  unassigned: UnassignedUnitsSchema,
});
export type CoderList = z.infer<typeof CoderListSchema>;

/**
 * The query of `GET /study/:studyId/coders`: a page (`after`: the id of the
 * last coder of the page before), and `details=true` for their names, email addresses and participant ids (only
 * for who may see personal data: else 403).
 */
export const CodersQuerySchema = z.object({
  after: z.string().min(1).optional(),
  limit: ListQuerySchema.shape.limit,
  details: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});

/** The most coders one request creates. */
export const MAX_CODERS_PER_REQUEST = 5000;

/** The highest "most units" a coder can be given (`maxUnits`; the database column is a 32-bit integer). */
export const MAX_UNITS_PER_CODER = 1_000_000;

/**
 * Body of `POST /study/:studyId/coders`: a team's coders to create
 * (`joinedBy: invited`), each with an email address (unique in the study)
 * and optionally a name. A crowd has no coders the researchers add (400).
 */
export const CodersCreateSchema = z.object({
  coders: z
    .array(z.object({ email: CoderEmailSchema, name: CoderNameSchema.optional() }))
    .min(1)
    .max(MAX_CODERS_PER_REQUEST),
});
export type CodersCreate = z.infer<typeof CodersCreateSchema>;

/** Response of `POST /study/:studyId/coders`: the coders created, with their ids and details, in the order given. */
export const CodersCreatedSchema = z.object({ coders: z.array(CoderResponseSchema) });
export type CodersCreated = z.infer<typeof CodersCreatedSchema>;

/**
 * Body of `PATCH /study/:studyId/coders/:coder`: a signed-in coder's name
 * (null: none) or email address, or any coder's pseudo-ID. At least one.
 */
export const CoderPatchSchema = z
  .object({
    name: CoderNameSchema.nullable().optional(),
    email: CoderEmailSchema.optional(),
    pseudoId: CoderNameSchema.optional(),
  })
  .refine((p) => p.name !== undefined || p.email !== undefined || p.pseudoId !== undefined, {
    message: "Give a name, an email address or a pseudo-ID",
  });
export type CoderPatch = z.infer<typeof CoderPatchSchema>;

/** How long a claim link works after it was made. */
export const CLAIM_LINK_DAYS = 30;

/**
 * Response of `POST /study/:studyId/coders/:coder/claim-link`: a new claim
 * link for a team's coder not linked to an account (docs/coder-identity.md
 * §5): its token (shown this once) and when it stops working. It replaces
 * the coder's earlier one.
 */
export const ClaimLinkSchema = z.object({ token: z.string(), expiresAt: z.coerce.date() });
export type ClaimLink = z.infer<typeof ClaimLinkSchema>;

/** The page of a claim link: `/code/<deployment>/join?key=<token>`. */
export const claimLinkPath = (deployment: string, token: string) =>
  `/code/${deployment}/join?key=${encodeURIComponent(token)}`;

/** Body of `POST /coder/claim/check` and `POST /coder/claim`: the claim link's study and token. */
export const ClaimRequestSchema = z.object({ deployment: z.string().min(1), token: z.string().min(1).max(200) });
export type ClaimRequest = z.infer<typeof ClaimRequestSchema>;

/** Response of `POST /coder/claim/check`: the study the link joins (its public title; null without one). */
export const ClaimCheckSchema = z.object({ title: z.string().nullable() });
export type ClaimCheck = z.infer<typeof ClaimCheckSchema>;

/** Response of `POST /coder/claim`: the study's link secret, to start coding there (null: no link takes coders yet). */
export const ClaimedSchema = z.object({ link: z.string().nullable() });
export type Claimed = z.infer<typeof ClaimedSchema>;

/** What a blocked coder sees when the researchers wrote nothing else. */
export const DEFAULT_BLOCK_MESSAGE = "You can't continue in this study. Your answers are saved.";

/** The message for blocked coders the researchers write (plain text). */
export const BlockMessageSchema = z.string().trim().min(1).max(2000);

/**
 * Body of `POST /study/:studyId/coders/update`: whether these coders (by
 * id) are blocked, with what blocked coders are told (`blockMessage`; left
 * out: `DEFAULT_BLOCK_MESSAGE`), and/or their own most units (`maxUnits`,
 * units divided automatically: in place of `unitsPerCoder.max`; null: that
 * default). Applies at once. Unblocking clears the message.
 */
export const CodersUpdateSchema = z
  .object({
    coders: z.array(z.string().min(1)).min(1).max(MAX_CODERS_PER_REQUEST),
    blocked: z.boolean().optional(),
    blockMessage: BlockMessageSchema.optional(),
    maxUnits: z.number().int().positive().max(MAX_UNITS_PER_CODER).nullable().optional(),
  })
  .refine((u) => u.blocked !== undefined || u.maxUnits !== undefined, {
    message: "Say whether the coders are blocked, or their most units",
  });
export type CodersUpdate = z.infer<typeof CodersUpdateSchema>;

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
 * A study's link (docs/coder-identity.md §3): one per study, made at its
 * first deploy (docs/architecture.md §7). A crowd takes part by it; a
 * team's coders open it to sign in. The researcher can revoke it, reopen
 * it, or give it a new secret.
 */
export const LinkResponseSchema = z.object({
  /** Its name ("Open link"). */
  label: z.string(),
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
  /** Set when the link was retired: no new coders. */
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
