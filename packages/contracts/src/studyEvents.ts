import { z } from "zod";

/**
 * What changed in a study, coarsely: each topic is a group of the
 * researcher pages' data, which the client asks for again.
 *
 * - `study`: its name, settings, team and roles
 * - `design`: its design versions (and what deploying them would change)
 * - `units`: units, unit fields and sets
 * - `coders`: expert coders, and deleting coders' data
 * - `links`: the coder links
 * - `deployment`: what is deployed, live or paused
 * - `results`: answers, coder sessions and their progress
 */
export const STUDY_TOPICS = ["study", "design", "units", "coders", "links", "deployment", "results"] as const;
export const StudyTopicSchema = z.enum(STUDY_TOPICS);
export type StudyTopic = z.infer<typeof StudyTopicSchema>;

/** Who made a change: a researcher in the web client, a script with an API key, an AI assistant over MCP, or coders at work. */
export const ChangedViaSchema = z.enum(["web", "key", "mcp", "coder"]);
export type ChangedVia = z.infer<typeof ChangedViaSchema>;

/**
 * An event of `GET /study/:studyId/events` (docs/api/researcher.md "Live
 * updates"): `changed`, with the topics that changed. No content and no ids
 * besides the study's: the client asks again, with its own permissions.
 * Other types may come later (e.g. who else has the study open); clients
 * ignore types they don't know.
 */
export const StudyEventSchema = z.object({
  type: z.literal("changed"),
  what: z.array(StudyTopicSchema),
  by: z.object({ via: ChangedViaSchema }).optional(),
});
export type StudyEvent = z.infer<typeof StudyEventSchema>;
