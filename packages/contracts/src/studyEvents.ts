import { z } from "zod";
import { IdSchema } from "./common.js";
import { VIA } from "./logs.js";

/**
 * What changed in a study, coarsely: each topic is a group of the
 * researcher pages' data, which the client asks for again.
 *
 * - `study`: its name, settings, team and roles
 * - `design`: its design versions (and what deploying them would change)
 * - `units`: units, unit fields and sets
 * - `coders`: the study's coders (who is in, how they get units, who is coding now), and deleting coders' data
 * - `links`: the coder links
 * - `deployment`: what is deployed, live or paused
 * - `results`: answers, coder sessions and their progress
 * - `history`: the study's history (who changed what)
 * - `keys`: the keys that reach the study, and its key settings (API keys' scopes, the AI policy)
 */
export const STUDY_TOPICS = [
  "study",
  "design",
  "units",
  "coders",
  "links",
  "deployment",
  "results",
  "history",
  "keys",
] as const;
export const StudyTopicSchema = z.enum(STUDY_TOPICS);
export type StudyTopic = z.infer<typeof StudyTopicSchema>;

/** Who made a change: a researcher in the web client, a script with an API key, an AI assistant over MCP, or coders at work. */
export const ChangedViaSchema = z.enum([...VIA, "coder"]);
export type ChangedVia = z.infer<typeof ChangedViaSchema>;

/** A study's pages in the web client: where a researcher is (`presence`). */
export const STUDY_PAGE_IDS = [
  "Overview",
  "Units",
  "Design",
  "Coders",
  "Deploy",
  "Links",
  "Results",
  "Settings",
  "Preview",
] as const;
export const StudyPageSchema = z.enum(STUDY_PAGE_IDS);
export type StudyPage = z.infer<typeof StudyPageSchema>;

/** A browser tab, by an id it makes up: presence is per tab (a user with two tabs leaves with the last). */
const PresenceTabSchema = z.string().min(1).max(64);

/** `POST /study/:studyId/presence`: the researcher is at work on this page of the study, in this tab. */
export const PresenceWriteSchema = z.object({ tab: PresenceTabSchema, page: StudyPageSchema });
export type PresenceWrite = z.infer<typeof PresenceWriteSchema>;

/** `DELETE /study/:studyId/presence`: this tab left the study's pages. */
export const PresenceLeaveSchema = z.object({ tab: PresenceTabSchema });
export type PresenceLeave = z.infer<typeof PresenceLeaveSchema>;

/** Someone at work in the study: their user id, name (else email), page, and since when on that page. */
export const PresentSchema = z.object({
  user: IdSchema,
  name: z.string(),
  page: StudyPageSchema,
  since: z.coerce.date(),
});
export type Present = z.infer<typeof PresentSchema>;

/** `changed`: the topics that changed. No content and no ids besides the study's: the client asks again, with its own permissions. */
export const StudyChangedEventSchema = z.object({
  type: z.literal("changed"),
  what: z.array(StudyTopicSchema),
  by: z.object({ via: ChangedViaSchema }).optional(),
});

/** `presence`: who else is at work in the study now (everyone but the stream's own user), and where. */
export const PresenceEventSchema = z.object({
  type: z.literal("presence"),
  who: z.array(PresentSchema),
});
export type PresenceEvent = z.infer<typeof PresenceEventSchema>;

/**
 * An event of `GET /study/:studyId/events` (docs/api/researcher.md "Live
 * updates"), by its `type`. Other types may come later; clients ignore
 * types they don't know.
 */
export const StudyEventSchema = z.discriminatedUnion("type", [StudyChangedEventSchema, PresenceEventSchema]);
export type StudyEvent = z.infer<typeof StudyEventSchema>;
