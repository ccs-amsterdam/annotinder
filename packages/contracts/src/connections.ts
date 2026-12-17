import { z } from "zod";
import { IdSchema } from "./common.js";

// Joining a team's study, and the connections it makes between users
// (docs/coder-identity.md §5): a coder who joins and the study's
// researchers see each other's name and email address.

/**
 * Body of `POST /coder/join/check` and `POST /coder/join`: the study (its
 * public id), and the link it was opened with (`link`, its secret: needed
 * to sign up) or a claim link's token (`token`).
 */
export const JoinRequestSchema = z.object({
  deployment: z.string().min(1).max(100),
  link: z.string().min(1).max(200).optional(),
  token: z.string().min(1).max(200).optional(),
});
export type JoinRequest = z.infer<typeof JoinRequestSchema>;

/** A researcher of a study, on its join screen: their name and address, the contact person, and how many studies they share with the viewer. */
export const StudyResearcherSchema = z.object({
  name: z.string().nullable(),
  email: z.string(),
  contact: z.boolean(),
  /** Studies the viewer and this researcher share now (`Connection.studies`); 0: not connected. */
  studies: z.number().int().nonnegative(),
});
export type StudyResearcher = z.infer<typeof StudyResearcherSchema>;

/**
 * Response of `POST /coder/join/check`: the study (its public title), its
 * researchers, and, when the login has a role in it, the study's id (for
 * its preview): a researcher may join as a coder or preview.
 */
export const JoinCheckSchema = z.object({
  title: z.string().nullable(),
  researchers: z.array(StudyResearcherSchema),
  researcherOf: IdSchema.nullable(),
});
export type JoinCheck = z.infer<typeof JoinCheckSchema>;

/** Response of `POST /coder/join`: the study's link secret, to start coding there (null: no link takes coders yet). */
export const JoinedSchema = z.object({ link: z.string().nullable() });
export type Joined = z.infer<typeof JoinedSchema>;

/**
 * Who may see a user's name and address among their connections
 * (`users.details_shown`): connected users who share a study with them now
 * (`shared`, the default), or all connected users (`always`).
 */
export const DetailsShownSchema = z.enum(["shared", "always"]);
export type DetailsShown = z.infer<typeof DetailsShownSchema>;

/** A private tag on a connection: short, no line breaks. */
const TagSchema = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .regex(/^[^\n\r\t]+$/, "A tag is one line");

/** Body of `PUT /me/connections/:userId/tags`: the user's own tags on a connection (replaced; empty: none). */
export const ConnectionTagsSchema = z.object({ tags: z.array(TagSchema).max(20) });
export type ConnectionTags = z.infer<typeof ConnectionTagsSchema>;

/**
 * A connected user (docs/coder-identity.md §5): their name and address
 * where the viewer may see them (`DetailsShown`; else null), how many
 * studies the two share now, whether they have a role in any study, and
 * the viewer's own private tags.
 */
export const ConnectionSchema = z.object({
  userId: IdSchema,
  name: z.string().nullable(),
  email: z.string().nullable(),
  studies: z.number().int().nonnegative(),
  researcher: z.boolean(),
  tags: z.array(z.string()),
});
export type Connection = z.infer<typeof ConnectionSchema>;

/** Where a coder's request to delete their data in a team's study stands: asked, or done (none of their answers are left). */
export const DeletionStateSchema = z.enum(["requested", "done"]);
export type DeletionState = z.infer<typeof DeletionStateSchema>;

/**
 * A team's study the signed-in coder joined (or asked to delete their data
 * in), for the coder's page: its public title, when they joined and left,
 * the deletion request, and its researchers (by user id; with name and
 * address where the coder may see them).
 */
export const TeamStudySchema = z.object({
  deployment: z.string(),
  title: z.string().nullable(),
  joinedAt: z.coerce.date().nullable(),
  leftAt: z.coerce.date().nullable(),
  deletion: DeletionStateSchema.nullable(),
  researchers: z.array(
    z.object({ userId: IdSchema, name: z.string().nullable(), email: z.string().nullable(), contact: z.boolean() }),
  ),
});
export type TeamStudy = z.infer<typeof TeamStudySchema>;

/** Response of `GET /coder/team`: the coder's team studies, their connections, and who may see their details. */
export const TeamOverviewSchema = z.object({
  studies: z.array(TeamStudySchema),
  connections: z.array(ConnectionSchema),
  detailsShown: DetailsShownSchema,
});
export type TeamOverview = z.infer<typeof TeamOverviewSchema>;

/** Body of `POST /coder/team/:deployment/leave`: leave the study, and/or ask for the coder's data to be deleted. */
export const LeaveRequestSchema = z.object({ deleteData: z.boolean() });
export type LeaveRequest = z.infer<typeof LeaveRequestSchema>;

/** Body and response of `PUT /coder/team/settings`. */
export const TeamSettingsSchema = z.object({ detailsShown: DetailsShownSchema });
export type TeamSettings = z.infer<typeof TeamSettingsSchema>;
