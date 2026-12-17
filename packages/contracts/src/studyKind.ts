import { z } from "zod";

// Who a study's coders are (docs/architecture.md §6.1), chosen when the
// study is made and never changed (to change it, copy the study): a team of
// known coders, whom the researchers add and who sign in with their email
// address, or a crowd, who take part by the study's link without signing in
// (the link can carry a participant id).

/** A study's coders: a `team` (sign in by email) or a `crowd` (by the link). */
export const StudyKindSchema = z.enum(["team", "crowd"]);
export type StudyKind = z.infer<typeof StudyKindSchema>;

/**
 * How a coder came in, set when the coder is made and never changed:
 * `invited` (a team's coder, added by the researchers), `signed_up` (a
 * team's coder who joined on the study's link, `selfSignUp`),
 * `participant_id` (a crowd's coder, by a link with a participant id) or
 * `public` (by a link without one). A team's coders sign in; the others
 * are known by their device and their continue link.
 */
export const JoinedBySchema = z.enum(["invited", "signed_up", "participant_id", "public"]);
export type JoinedBy = z.infer<typeof JoinedBySchema>;

/** The ways a team's coders come in: they sign in. */
export const SIGNS_IN: readonly JoinedBy[] = ["invited", "signed_up"];

/** Whether a coder who came in this way signs in (else they are known by their device and continue link). */
export const signsIn = (joinedBy: JoinedBy): boolean => SIGNS_IN.includes(joinedBy);
