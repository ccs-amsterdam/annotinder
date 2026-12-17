import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type {
  AnswerTiming,
  ConditionSource,
  DeletionRequest,
  DisplayChange,
  JoinedBy,
  SessionEnd,
  VariableValue,
} from "@annotinder/contracts";
import type { CoderAssignments } from "../../runtime/types.js";
import { bigId, timestamptz } from "./columns.js";
import { users } from "./accounts.js";
import { designVersions, links, studies } from "./studies.js";
import { units, unitVersions } from "./units.js";

// Coders and their answers.

/**
 * The study's coders (docs/coder-identity.md §2), by their id (`coder`):
 * random, per study, never changed, and saying nothing about the person.
 * joined_by: how the coder came in, never changed (contracts studyKind.ts):
 * `invited` (a team's coder: the researchers added their address) or
 * `signed_up` (a team's coder who joined on the link), who sign in;
 * `participant_id` or `public` (a crowd's coder, made when a session starts
 * on the link). user_id: the login of a team's coder: the account they
 * sign in with, or the shadow user of their address (claimed at its owner's
 * first login, as roles are); none: they join with a claim link
 * (claim_key_hash: its token's hash, until claim_expires_at). blocked_at:
 * the researchers blocked the coder, who can't continue; block_message:
 * what they are told then (null: contracts `DEFAULT_BLOCK_MESSAGE`). pseudo_id:
 * what researchers see and download (the participant id where there is one,
 * else three random words), changeable, unique per study. Personal data:
 * name (of a coder who signs in, optional, needn't be unique), email (a
 * team's coder's address, as the researchers know them; one coder's per
 * study), participant_id
 * (the id from the link, unique per study) and url_details (a crowd's
 * coder's details from the link, by URL parameter name: those the design
 * marks personal data). email_verified_at: when the coder
 * first signed in as this coder (cleared when the researchers change the
 * address). joined_at: when a team's coder joined on the join screen
 * (none: invited, not joined yet; no units or session before); left_at:
 * they left (no more units). max_units: the coder's own most units per part where units are
 * divided automatically (null: the distribution's `unitsPerCoder.max`).
 * Lists go by created, then coder.
 */
export const coders = pgTable(
  "coders",
  {
    studyId: integer()
      .notNull()
      .references(() => studies.id, { onDelete: "cascade" }),
    coder: text().notNull(),
    joinedBy: text().$type<JoinedBy>().notNull(),
    blockedAt: timestamptz(),
    blockMessage: text(),
    pseudoId: text().notNull(),
    name: text(),
    email: text(),
    emailVerifiedAt: timestamptz(),
    userId: integer().references(() => users.id, { onDelete: "set null" }),
    claimKeyHash: text().unique("coders_claim_key_hash_key"),
    claimExpiresAt: timestamptz(),
    joinedAt: timestamptz(),
    leftAt: timestamptz(),
    participantId: text(),
    urlDetails: jsonb().$type<Record<string, string>>().notNull().default({}),
    maxUnits: integer(),
    created: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "coders_pkey", columns: [t.studyId, t.coder] }),
    uniqueIndex("coders_email_lower").on(t.studyId, sql`lower(${t.email})`),
    // One coder per login in a study
    uniqueIndex("coders_study_user").on(t.studyId, t.userId),
    // A signed-in coder's studies (the coder home)
    index("coders_user")
      .on(t.userId)
      .where(sql`${t.userId} IS NOT NULL`),
    uniqueIndex("coders_participant_id_lower").on(t.studyId, sql`lower(${t.participantId})`),
    uniqueIndex("coders_pseudo_id_lower").on(t.studyId, sql`lower(${t.pseudoId})`),
    index("coders_created").on(t.studyId, t.created, t.coder),
    check("coders_max_units_check", sql`${t.maxUnits} > 0`),
    check("coders_joined_by_check", sql`${t.joinedBy} IN ('invited', 'signed_up', 'participant_id', 'public')`),
    // A coder who signs in has no participant id; one who joined by a link no name, email address or login
    check("coders_sign_in_check", sql`${t.joinedBy} NOT IN ('invited', 'signed_up') OR ${t.participantId} IS NULL`),
    // Only a team's coder joins; one who left had joined
    check(
      "coders_joined_check",
      sql`(${t.joinedAt} IS NULL OR ${t.joinedBy} IN ('invited', 'signed_up')) AND (${t.leftAt} IS NULL OR ${t.joinedAt} IS NOT NULL)`,
    ),
    check(
      "coders_link_check",
      sql`${t.joinedBy} NOT IN ('participant_id', 'public') OR (${t.name} IS NULL AND ${t.email} IS NULL AND ${t.userId} IS NULL AND ${t.claimKeyHash} IS NULL)`,
    ),
  ],
);

/**
 * A team's coder asked, on leaving, for their data in the study to be
 * deleted (docs/coder-identity.md §8): by their login, so they can see it
 * was done once none of their sessions is left, also after the coder's row
 * is deleted. Their sessions carry the request for the researchers.
 */
export const coderDeletionRequests = pgTable(
  "coder_deletion_requests",
  {
    studyId: integer()
      .notNull()
      .references(() => studies.id, { onDelete: "cascade" }),
    userId: integer()
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    requestedAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "coder_deletion_requests_pkey", columns: [t.studyId, t.userId] }),
    index("coder_deletion_requests_user").on(t.userId),
  ],
);

/**
 * Coder sessions: one coder's run through a study (docs/coder-identity.md).
 * link_id: the link they came with; coder: the coder's id
 * (`$session.coder`), one of the study's coders; session: its stored
 * `$session` values (the coder's id, URL parameters, linked random
 * conditions); assignments: the loops they reached; ended: how the session
 * ended; first_completed: when it was first completed (it stays when the
 * coder reopens it); condition_sources: per experiment, whether the link's
 * URL parameter set its condition (`link`) or it was `drawn`;
 * deletion_request: they asked for their answers to be deleted;
 * deletion_key: what a coder who quit asks that with (made when they quit).
 * continue_key: the session's continue link (docs/coder-identity.md
 * §4), made when the coder first asks for it. Stored as it is, not as a
 * hash: the coder can see it again any time, and nothing long-lived may
 * depend on ANNOTINDER_SECRET. Whoever reads the database can read the
 * answers anyway.
 */
export const coderSessions = pgTable(
  "coder_sessions",
  {
    id: bigId().primaryKey().generatedAlwaysAsIdentity(),
    studyId: integer()
      .notNull()
      .references(() => studies.id, { onDelete: "cascade" }),
    linkId: bigId()
      .notNull()
      .references(() => links.id),
    email: text(),
    coder: text().notNull(),
    session: jsonb().$type<Record<string, string>>().notNull().default({}),
    assignments: jsonb().$type<CoderAssignments>().notNull().default({}),
    created: timestamptz().notNull().defaultNow(),
    ended: jsonb().$type<SessionEnd>(),
    firstCompleted: timestamptz(),
    conditionSources: jsonb().$type<Record<string, ConditionSource>>().notNull().default({}),
    deletionRequest: jsonb().$type<DeletionRequest>(),
    deletionKey: text().unique("coder_sessions_deletion_key_key"),
    /** How the coder's screen looked, and when it changed (keys, width class, theme), at most 100. */
    display: jsonb().$type<DisplayChange[]>().notNull().default([]),
    /** How many units the coder had in the loops they reached, when they last loaded the session (for "new units" notices). */
    knownUnits: integer(),
    continueKey: text().unique("coder_sessions_continue_key_key"),
    /** A researcher of the study coded on its link anyway (docs/coder-identity.md §5): marked, never left out by itself. */
    researcher: boolean().notNull().default(false),
  },
  (t) => [
    index("coder_sessions_email").on(t.studyId, sql`lower(${t.email})`),
    index("coder_sessions_coder").on(t.studyId, t.coder),
    index("coder_sessions_link").on(t.linkId),
    // A session's coder is one of the study's; deleting the coder deletes their sessions
    foreignKey({
      name: "coder_sessions_coder_fkey",
      columns: [t.studyId, t.coder],
      foreignColumns: [coders.studyId, coders.coder],
    }).onDelete("cascade"),
  ],
);

/**
 * A session's devices (a cookie; key_hash: its hash), with coarse details.
 * key_hash NULL: the coder removed the device from the session (the row
 * stays: the answers made on it name it). same_device_as: another key of
 * the device in that row (a continue link gives a device two: without and
 * with the participant id); a device is listed once, by its first row.
 */
export const sessionDevices = pgTable(
  "session_devices",
  {
    id: bigId().primaryKey().generatedAlwaysAsIdentity(),
    studyId: integer()
      .notNull()
      .references(() => studies.id, { onDelete: "cascade" }),
    sessionId: bigId()
      .notNull()
      .references(() => coderSessions.id, { onDelete: "cascade" }),
    keyHash: text().unique("session_devices_key_hash_key"),
    sameDeviceAs: bigId(),
    deviceType: text(),
    browser: text(),
    os: text(),
    created: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    index("session_devices_session").on(t.sessionId),
    index("session_devices_same_device_as")
      .on(t.sameDeviceAs)
      .where(sql`${t.sameDeviceAs} IS NOT NULL`),
    foreignKey({
      name: "session_devices_same_device_as_fkey",
      columns: [t.sameDeviceAs],
      foreignColumns: [t.id],
    }).onDelete("cascade"),
  ],
);

/**
 * Sessions whose data was deleted: the ids downloaded results use (the
 * session's and the coder's), and when (no foreign key to the session: it
 * is gone). Of a participant id what the researcher chose to keep,
 * to pass on to the panel: the id (participant_id) or its hash
 * (participant_id_hash: SHA-256 of the id as stored, hex). Nothing else
 * that identifies the person: no email address, no name.
 */
export const sessionDeletions = pgTable(
  "session_deletions",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    studyId: integer()
      .notNull()
      .references(() => studies.id, { onDelete: "cascade" }),
    sessionId: bigId().notNull(),
    coder: text(),
    participantId: text(),
    participantIdHash: text(),
    requestedAt: timestamptz(),
    deletedAt: timestamptz().notNull().defaultNow(),
    deletedBy: text(),
    answers: integer().notNull(),
  },
  (t) => [index("session_deletions_study").on(t.studyId, t.deletedAt)],
);

/**
 * Answers: one row per (unit, coder, question); unit_id NULL: a coder-level
 * answer (outside unit loops). Reset answers are retired (retired_at), never
 * deleted; only live rows count, and only those are unique. With the design
 * version and (for a unit's answer) unit version the coder answered under, the device, the
 * browser's timing; assigned: set by the server (experiments);
 * frozen: units were coded with it, so it can't change.
 */
export const annotationValues = pgTable(
  "annotation_values",
  {
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    studyId: integer()
      .notNull()
      .references(() => studies.id, { onDelete: "cascade" }),
    sessionId: bigId()
      .notNull()
      .references(() => coderSessions.id, { onDelete: "cascade" }),
    unitId: bigId().references(() => units.id),
    unitVersionId: bigId().references(() => unitVersions.id),
    designVersionId: bigId()
      .notNull()
      .references(() => designVersions.id),
    deviceId: bigId().references(() => sessionDevices.id, { onDelete: "set null" }),
    variable: text().notNull(),
    value: jsonb().$type<VariableValue>().notNull(),
    timing: jsonb().$type<AnswerTiming>(),
    assigned: boolean().notNull().default(false),
    frozen: boolean().notNull().default(false),
    created: timestamptz().notNull(),
    updated: timestamptz().notNull(),
    retiredAt: timestamptz(),
  },
  (t) => [
    index("annotation_values_coder").on(t.studyId, t.sessionId, t.unitId),
    index("annotation_values_created").on(t.studyId, t.created),
    index("annotation_values_variable").on(t.studyId, t.variable),
    uniqueIndex("annotation_values_live")
      .on(t.unitId, t.sessionId, t.variable)
      .where(sql`${t.retiredAt} IS NULL`),
    uniqueIndex("annotation_values_coder_live")
      .on(t.sessionId, t.variable)
      .where(sql`${t.retiredAt} IS NULL AND ${t.unitId} IS NULL`),
    index("annotation_values_study").on(t.studyId, t.id),
    index("annotation_values_unit_version").on(t.unitVersionId),
    index("annotation_values_design_version").on(t.designVersionId),
    index("annotation_values_device").on(t.deviceId),
    // An answer about a unit says which version of it the coder saw
    check("annotation_values_unit_version_check", sql`${t.unitId} IS NULL OR ${t.unitVersionId} IS NOT NULL`),
  ],
);
