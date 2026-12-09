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
  CoderKind,
  DeletionRequest,
  DisplayChange,
  SessionEnd,
  VariableValue,
} from "@annotinder/contracts";
import type { CoderAssignments } from "../../runtime/types.js";
import { bigId, timestamptz } from "./columns.js";
import { designVersions, links, studies } from "./studies.js";
import { units, unitVersions } from "./units.js";

// Coders and their answers.

/**
 * The study's coders (docs/coder-identity.md §2), by their id (`coder`):
 * random, per study, never changed, and saying nothing about the person.
 * kind: `expert` (made by the researchers; the values of the units'
 * `coder_set`) or `crowd` (made when a session starts). pseudonym: a
 * readable id, changeable, unique per study. Personal data: name (an
 * expert coder's, required, unique per study), email (the address an
 * expert coder signs in with, one coder's per study) and participant_id (a
 * crowd's id from the link, unique per study). email_verified_at: when the
 * coder first signed in with that address where the study requires sign-in
 * (cleared when the researchers change it). Lists go by created, then
 * coder.
 */
export const coders = pgTable(
  "coders",
  {
    studyId: integer()
      .notNull()
      .references(() => studies.id, { onDelete: "cascade" }),
    coder: text().notNull(),
    kind: text().$type<CoderKind>().notNull(),
    pseudonym: text().notNull(),
    name: text(),
    email: text(),
    emailVerifiedAt: timestamptz(),
    participantId: text(),
    created: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "coders_pkey", columns: [t.studyId, t.coder] }),
    uniqueIndex("coders_name_lower").on(t.studyId, sql`lower(${t.name})`),
    uniqueIndex("coders_email_lower").on(t.studyId, sql`lower(${t.email})`),
    // An expert coder's studies, by their address (the coder home)
    index("coders_email")
      .on(sql`lower(${t.email})`)
      .where(sql`${t.email} IS NOT NULL`),
    uniqueIndex("coders_participant_id_lower").on(t.studyId, sql`lower(${t.participantId})`),
    uniqueIndex("coders_pseudonym_lower").on(t.studyId, sql`lower(${t.pseudonym})`),
    index("coders_created").on(t.studyId, t.created, t.coder),
    check("coders_kind_check", sql`${t.kind} IN ('expert', 'crowd')`),
    // An expert coder has a name and no participant id; a crowd's coder no name and no email address
    check("coders_expert_check", sql`${t.kind} <> 'expert' OR (${t.name} IS NOT NULL AND ${t.participantId} IS NULL)`),
    check("coders_crowd_check", sql`${t.kind} <> 'crowd' OR (${t.name} IS NULL AND ${t.email} IS NULL)`),
  ],
);

/**
 * Coder sessions: one coder's run through a study (docs/coder-identity.md).
 * link_id: the link they came with; coder: the coder's id
 * (`$session.coder`), one of the study's coders; session: its stored
 * `$session` values (the coder's id, URL parameters, linked random
 * conditions); assignments: the loops they reached; ended: how the session
 * ended; deletion_request: they asked for their answers to be deleted.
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
    deletionRequest: jsonb().$type<DeletionRequest>(),
    /** How the coder's screen looked, and when it changed (keys, width class, theme), at most 100. */
    display: jsonb().$type<DisplayChange[]>().notNull().default([]),
    /** How many units the coder had in the loops they reached, when they last loaded the session (for "new units" notices). */
    knownUnits: integer(),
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

/** A session's devices (a cookie; key_hash: its hash), with coarse details. */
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
    keyHash: text().notNull().unique("session_devices_key_hash_key"),
    deviceType: text(),
    browser: text(),
    os: text(),
    created: timestamptz().notNull().defaultNow(),
  },
  (t) => [index("session_devices_session").on(t.sessionId)],
);

/**
 * Sessions whose data was deleted: the ids downloaded results use (the
 * session's and the coder's), and when (no foreign key to the session: it
 * is gone). Of a crowd's participant id what the researcher chose to keep,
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
 * Continuing a session on another device: a short-lived token (stored as a
 * hash); participant_id: the participant id the session's link carried, for
 * the new device's keys.
 */
export const transfers = pgTable("transfers", {
  tokenHash: text().primaryKey(),
  studyId: integer()
    .notNull()
    .references(() => studies.id, { onDelete: "cascade" }),
  sessionId: bigId()
    .notNull()
    .references(() => coderSessions.id, { onDelete: "cascade" }),
  participantId: text(),
  expires: timestamptz().notNull(),
});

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
