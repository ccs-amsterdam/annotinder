import { z } from "zod";
import { CoderSignupSchema, DEFAULT_CODER_SIGNUP, type CoderSignup } from "./coderSignup.js";
import { ParticipantParamSchema } from "./design/session.js";

// How coders join a study (docs/architecture.md §6.1): a study setting on
// the Coders page, not part of the design. Either coders sign in (the
// researchers add them by email address; optionally anyone with the link
// can sign up), or they join by the link without signing in (optionally
// with a participant id in the link). Saved as a draft; deploying applies
// it. It decides how *new* coders get in: a coder who is in gets back in
// the way they joined (`JoinedBy`), whatever the setting is now.

/** Coders sign in with an email address. `signup`: anyone with the link can sign up (left out: nobody). */
export const SignInJoinSchema = z.strictObject({
  signIn: z.literal(true),
  signup: CoderSignupSchema.optional(),
});
export type SignInJoin = z.infer<typeof SignInJoinSchema>;

/**
 * Coders join by the link, without signing in. `participantParam`: the
 * link carries a participant id (left out: anyone, a public link).
 * `maxCoders`: the link takes at most this many coders.
 */
export const LinkJoinSchema = z.strictObject({
  signIn: z.literal(false),
  participantParam: ParticipantParamSchema.optional(),
  maxCoders: z.number().int().positive().optional(),
});
export type LinkJoin = z.infer<typeof LinkJoinSchema>;

/** How coders join a study: signed in, or by the link. */
export const JoinSchema = z.discriminatedUnion("signIn", [SignInJoinSchema, LinkJoinSchema]);
export type Join = z.infer<typeof JoinSchema>;

/** Joining by a public link: what previews run as, and a study that hasn't chosen yet. */
export const PUBLIC_JOIN: LinkJoin = { signIn: false };

/**
 * How a coder joined, set when the coder is made and never changed:
 * `invited` (the researchers added their email address), `signup` (signed
 * up by the link), `participant_id` (a link with a participant id) or
 * `public` (a link without one). The first two sign in.
 */
export const JoinedBySchema = z.enum(["invited", "signup", "participant_id", "public"]);
export type JoinedBy = z.infer<typeof JoinedBySchema>;

/** Whether a coder who joined this way signs in (else they are known by their device and continue link). */
export const signsIn = (joinedBy: JoinedBy): boolean => joinedBy === "invited" || joinedBy === "signup";

/** Whether new coders must sign in to start. */
export function loginRequired(join: Join | null | undefined): boolean {
  return join?.signIn === true;
}

/** Who can sign up by the link (nobody without sign-in, or when it isn't open). */
export function joinSignup(join: Join | null | undefined): CoderSignup {
  return join?.signIn ? (join.signup ?? DEFAULT_CODER_SIGNUP) : DEFAULT_CODER_SIGNUP;
}

/** The participant id a link carries, if coders join by a link with one. */
export function joinParticipantParam(join: Join | null | undefined) {
  return join?.signIn === false ? join.participantParam : undefined;
}

/** The most coders the link takes: a link's own limit. */
export function linkMaxCoders(join: Join | null | undefined): number | undefined {
  return join?.signIn === false ? join.maxCoders : undefined;
}

/**
 * What happens to the coders who are in when a setting changes (asked when
 * saving the draft, applied by the deploy): `keep` (they continue as they
 * were), `move` (they get the new way of getting units) or `block` (they
 * can't continue).
 */
export const ExistingCodersSchema = z.enum(["keep", "move", "block"]);
export type ExistingCoders = z.infer<typeof ExistingCodersSchema>;

/** What a blocked coder sees when the researchers wrote nothing else. */
export const DEFAULT_BLOCK_MESSAGE = "You can't continue in this study. Your answers are saved.";

/** The message for blocked coders the researchers write (plain text). */
export const BlockMessageSchema = z.string().trim().min(1).max(2000);

/**
 * The coders a change of setting is about: those who can still continue
 * (`canContinue`; of those, `reopenable` finished but can reopen), and
 * those who finished for good (`finished`: nothing changes for them).
 */
export const AffectedCodersSchema = z.object({
  canContinue: z.number().int().nonnegative(),
  reopenable: z.number().int().nonnegative(),
  finished: z.number().int().nonnegative(),
});
export type AffectedCoders = z.infer<typeof AffectedCodersSchema>;

/**
 * A change of setting that affects coders who are in: what was answered
 * (null: not yet), what can be answered, and who it is about.
 */
export const CoderChangeSchema = z.object({
  choice: ExistingCodersSchema.nullable(),
  /** With `choice` block: what the blocked coders are told (null: `DEFAULT_BLOCK_MESSAGE`). */
  blockMessage: z.string().nullable().optional(),
  choices: z.array(ExistingCodersSchema),
  affected: AffectedCodersSchema,
});
export type CoderChange = z.infer<typeof CoderChangeSchema>;

/**
 * The draft's changes that affect coders who are in (null: none): `join`,
 * sign-in turned on while coders joined without signing in; `distribution`,
 * another way of getting units than some coders have.
 */
export const CoderChangesSchema = z.object({
  join: CoderChangeSchema.nullable(),
  distribution: CoderChangeSchema.nullable(),
});
export type CoderChanges = z.infer<typeof CoderChangesSchema>;
