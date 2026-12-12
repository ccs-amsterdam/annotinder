import { z } from "zod";
import { IdSchema } from "./common.js";

// What the server records and shows back (docs/security.md "Logs and
// retention"): a user's recent account activity (their security log), a
// key's activity per day, and a study's history (who changed what).

/**
 * How a researcher's request came in: the web client (`web`; development
 * headers count as it), an API key (`key`), or an AI assistant over MCP with
 * an MCP key (`mcp`). Recorded with each study change and deploy.
 */
export const VIA = ["web", "key", "mcp"] as const;
export const ViaSchema = z.enum(VIA);
export type Via = z.infer<typeof ViaSchema>;

/** How many days of a key's activity a key list shows (today included). */
export const KEY_USAGE_DAYS = 7;

/**
 * A key's activity on one day (UTC, `YYYY-MM-DD`): its requests, and of
 * those the writes (not GET). A call through MCP counts once, however many
 * requests it makes inside the server.
 */
export const KeyUsageDaySchema = z.object({
  day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  requests: z.number().int().nonnegative(),
  writes: z.number().int().nonnegative(),
});
export type KeyUsageDay = z.infer<typeof KeyUsageDaySchema>;

/**
 * The events of the security log (docs/security.md); an entry may carry
 * another (a newer server's): show it as it is named.
 */
export const SECURITY_EVENTS = [
  "login",
  "identity_linked",
  "session_ended_at_provider",
  "session_ended_by_user",
  "api_key_created",
  "api_key_changed",
  "api_key_revoked",
  "key_scopes_changed",
  "ai_access_allowed",
  "ai_access_withdrawn",
  "study_exported",
  "answers_reset",
  "study_deleted",
  "study_users_changed",
  "pin_set",
  "pin_removed",
  "pin_used",
  "pin_failed",
] as const;
export type SecurityEvent = (typeof SECURITY_EVENTS)[number];

/** How many days of account activity `GET /me/activity` goes back. */
export const ACCOUNT_ACTIVITY_DAYS = 90;

/**
 * `GET /me/activity`: one entry of the user's security log, in a form to
 * show. `details` holds only what is shown: the login provider's host, the
 * second factor, a key's label, a study's name, a count.
 */
export const AccountActivitySchema = z.object({
  id: IdSchema,
  at: z.coerce.date(),
  event: z.string(),
  /** The client address of the request that did it (docs/security.md); null: not known. */
  address: z.string().nullable(),
  /** The browser of a login, coarsely ("Firefox on Linux"); null: not known or not a login. */
  device: z.string().nullable(),
  details: z.object({
    /** The login provider's host. */
    provider: z.string().optional(),
    /** A login: with a second factor. */
    mfa: z.boolean().optional(),
    /** A login to confirm a sensitive action (step-up). */
    stepUp: z.boolean().optional(),
    /** The key's label. */
    key: z.string().optional(),
    /** The study's name (null: deleted since, and its name wasn't recorded). */
    study: z.string().nullable().optional(),
    /** How many: sessions ended, answers reset, users changed. */
    count: z.number().int().optional(),
    /** An AI policy setting allowed or withdrawn (contracts aiPolicy.ts): design, deploy, results, units. */
    setting: z.string().optional(),
  }),
});
export type AccountActivity = z.infer<typeof AccountActivitySchema>;

/** The query of a page of account activity or of a study's history: newest first. */
export const LogPageQuerySchema = z.object({
  /** `next` of the page before; left out: the newest entries. */
  before: z.coerce.number().int().positive().optional(),
  /** The most entries (default 20, at most 100). */
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type LogPageQuery = z.input<typeof LogPageQuerySchema>;

export const AccountActivityPageSchema = z.object({
  events: z.array(AccountActivitySchema),
  /** Older entries: give this as `before`. */
  next: IdSchema.optional(),
});
export type AccountActivityPage = z.infer<typeof AccountActivityPageSchema>;

/**
 * The actions of a study's history (`StudyChange.what`); an entry may carry
 * another (a newer server's): show it as it is named.
 */
export const STUDY_CHANGES = [
  "study_created",
  "study_imported",
  "settings_changed",
  "team_changed",
  "key_scopes_changed",
  "ai_access_allowed",
  "ai_access_withdrawn",
  "design_version_created",
  "design_saved",
  "design_version_deleted",
  "units_uploaded",
  "unit_deleted",
  "unit_fields_changed",
  "sets_changed",
  "sets_deleted",
  "distribution_changed",
  "coders_added",
  "coder_changed",
  "coders_deleted",
  "deletion_postponed",
  "link_revoked",
  "link_reopened",
  "link_secret_changed",
  "recruiter_page_made",
  "recruiter_page_renewed",
  "recruiter_page_off",
  "deployed",
  "paused",
  "resumed",
  "deployment_changed",
  "answers_reset",
  "changed",
] as const;
export type StudyChangeWhat = (typeof STUDY_CHANGES)[number];

/**
 * `GET /study/:studyId/history`: who changed what in the study, and how.
 * `details`: counts and ids (a design version, a set group, coder ids),
 * never content.
 */
export const StudyChangeSchema = z.object({
  id: IdSchema,
  at: z.coerce.date(),
  what: z.string(),
  /** Their name, else their email address; null: a deleted account, or before an import. */
  by: z.string().nullable(),
  via: ViaSchema,
  /** The key's name to show: its assistant (MCP) or else its label, for `key` and `mcp`; null: none, or deleted. */
  keyName: z.string().nullable(),
  details: z.record(z.string(), z.unknown()),
});
export type StudyChange = z.infer<typeof StudyChangeSchema>;

export const StudyHistorySchema = z.object({
  changes: z.array(StudyChangeSchema),
  /** Older entries: give this as `before`. */
  next: IdSchema.optional(),
});
export type StudyHistory = z.infer<typeof StudyHistorySchema>;
