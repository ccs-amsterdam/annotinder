import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgTable, primaryKey, text } from "drizzle-orm/pg-core";
import { newPublicId } from "../publicId.js";
import {
  AI_DEFAULT_POLICY,
  STUDY_KEY_SCOPES,
  DEFAULT_REOPEN_MINUTES,
  type AiConsentSetting,
  type AiData,
  type AiLevel,
  type ApiScope,
  type DeploymentChanges,
  type Distribution,
  type GroupBalance,
  type ParticipantParam,
  type SelfSignUp,
  type StudyKind,
  type Via,
} from "@annotinder/contracts";
import { apiKeys, users } from "./accounts.js";
import { bigId, timestamptz } from "./columns.js";

// Studies: the design, its deployments, links. Almost everything belongs to
// one study and goes with it (ON DELETE CASCADE).

/**
 * A study. owner_id: who created it (counts against their plan); origin: an
 * example or recipe it came from; kind: who the coders are, a team or a
 * crowd (contracts studyKind.ts), fixed when it is made; max_coders: the
 * most coders (a team's who sign in, a crowd's); participant_param: the
 * URL parameter of a crowd's participant id (its individual links);
 * self_sign_up: a team's self sign-up (null: off; contracts `SelfSignUp`);
 * these three are drafts, as the distribution (deploying applies them);
 * contact_user_id: the contact person, a user with a role in the study
 * (docs/coder-identity.md §2); show_contact: a crowd shows them to its
 * coders; group_balance: how a
 * crowd's coders are spread over the groups of several group sets
 * (contracts groups.ts); reopen_minutes: how long coders can go
 * back after finishing (null: always, the session stays open); finish_minutes
 * and finish_by: the time to finish, after a coder starts and a date (null:
 * no limit; contracts `finishDeadline`); redirect_urls: panel return links by
 * setting name; distribution: which units coders get, the draft (deploying applies it); suspended_at: blocked by an admin; key_scopes: what API
 * keys may do in it, ai_level and ai_data: what MCP keys may (its AI policy;
 * docs/security.md "Keys"); step_up and second_factor: what its sensitive
 * actions need (contracts `StudySecurity`).
 */
export const studies = pgTable(
  "studies",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    /** What coder links and the coder API name the study by (random, never changed): not the sequential id. */
    publicId: text().notNull().unique("studies_public_id_key").$defaultFn(newPublicId),
    name: text().notNull(),
    ownerId: integer().references(() => users.id, { onDelete: "set null" }),
    origin: text(),
    kind: text().$type<StudyKind>().notNull(),
    maxCoders: integer(),
    participantParam: jsonb().$type<ParticipantParam>(),
    selfSignUp: jsonb().$type<SelfSignUp>(),
    contactUserId: integer().references(() => users.id, { onDelete: "set null" }),
    showContact: boolean().notNull().default(true),
    groupBalance: text().$type<GroupBalance>().notNull().default("each"),
    /** The researcher said the study has no units (a survey): its pages don't wait for an upload. */
    archived: boolean().notNull().default(false),
    reopenMinutes: integer().default(DEFAULT_REOPEN_MINUTES),
    finishMinutes: integer(),
    finishBy: timestamptz(),
    redirectUrls: jsonb().$type<Record<string, string>>().notNull().default({}),
    /** Which units coders get (contracts distribution.ts), as the Coders page saves it: deploying applies it. NULL: the Coders page isn't set up yet (the kind's default applies). */
    distribution: jsonb().$type<Distribution>(),
    created: timestamptz().notNull().defaultNow(),
    suspendedAt: timestamptz(),
    /** The most API keys may use in this study (contracts `STUDY_KEY_SCOPES`), set by its ADMINs. */
    keyScopes: text()
      .array()
      .$type<ApiScope[]>()
      .notNull()
      .default(sql.raw(`ARRAY[${STUDY_KEY_SCOPES.map((s) => `'${s}'`).join(", ")}]::text[]`)),
    /**
     * Its AI policy (contracts aiPolicy.ts), set by its ADMINs: what MCP keys
     * (AI assistants) may do in this study (contracts `aiScopesOf`). With
     * level `none` MCP keys don't see it at all, and read no data.
     */
    aiLevel: text().$type<AiLevel>().notNull().default(AI_DEFAULT_POLICY.level),
    aiData: text()
      .array()
      .$type<AiData[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Its sensitive actions need a recent login (contracts `StudySecurity`), set by its ADMINs. */
    stepUp: boolean().notNull().default(false),
    /** Its sensitive actions need a login with a second factor. */
    secondFactor: boolean().notNull().default(false),
  },
  (t) => [
    check("studies_kind_check", sql`${t.kind} IN ('team', 'crowd')`),
    check("studies_self_sign_up_check", sql`${t.selfSignUp} IS NULL OR ${t.kind} = 'team'`),
    check("studies_group_balance_check", sql`${t.groupBalance} IN ('each', 'combinations')`),
    check("studies_ai_level_check", sql`${t.aiLevel} IN ('none', 'design', 'deploy')`),
    check(
      "studies_ai_data_check",
      sql`${t.aiData} <@ ARRAY['results', 'units']::text[] AND (${t.aiLevel} <> 'none' OR ${t.aiData} = '{}')`,
    ),
  ],
);

/**
 * A study's AI consents (contracts `AI_CONSENT_STATEMENTS`): an ADMIN
 * confirmed a setting's statement to let MCP keys deploy, read the units or
 * read the answers; who and when. A setting turned off loses its consent.
 */
export const studyAiConsents = pgTable(
  "study_ai_consents",
  {
    studyId: integer()
      .notNull()
      .references(() => studies.id, { onDelete: "cascade" }),
    setting: text().$type<AiConsentSetting>().notNull(),
    at: timestamptz().notNull().defaultNow(),
    /** Who confirmed it; NULL: a deleted account. */
    userId: integer().references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [
    primaryKey({ columns: [t.studyId, t.setting] }),
    check("study_ai_consents_setting_check", sql`${t.setting} IN ('deploy', 'units', 'results')`),
  ],
);

/**
 * Design versions: the questions and their order (items), the session
 * settings, the declared unit fields (units), and the public part coders
 * see (public). Drafts are saved freely (revision: bumped on every save, for
 * conflicts); a deployed version becomes immutable: answers refer to it.
 */
export const designVersions = pgTable(
  "design_versions",
  {
    id: bigId().primaryKey().generatedAlwaysAsIdentity(),
    studyId: integer()
      .notNull()
      .references(() => studies.id, { onDelete: "cascade" }),
    note: text(),
    // The design format the items are in (contracts DESIGN_FORMAT_VERSION)
    formatVersion: integer().notNull(),
    // As stored; read through shared/designVersions.ts
    items: jsonb().$type<unknown>().notNull(),
    session: jsonb().$type<unknown>().notNull().default({}),
    units: jsonb().$type<unknown>().notNull().default({ fields: [] }),
    immutable: boolean().notNull().default(false),
    revision: integer().notNull().default(1),
    created: timestamptz().notNull().defaultNow(),
    updated: timestamptz().notNull().defaultNow(),
    updatedBy: text(),
    public: jsonb().$type<unknown>(),
  },
  (t) => [index("design_versions_study").on(t.studyId)],
);

/**
 * A study's deployment: the design version coders get now (at most one per
 * study). version: bumped per deploy (unit versions name deploys by it);
 * annotation_epoch: bumped when answers are reset; revision: bumped on any
 * change coders' sessions must notice; codings_basis: what the stored
 * codings (unit_codings) were counted under; new_units_message: what
 * returning coders who got new units are told (null: nothing);
 * distribution: which units coders get (contracts distribution.ts), as
 * deployed; max_coders, participant_param and self_sign_up: the rest of
 * the Coders setup as deployed (contracts `CodersSetup`; the study's are
 * the drafts).
 */
export const deployments = pgTable("deployments", {
  studyId: integer()
    .primaryKey()
    .references(() => studies.id, { onDelete: "cascade" }),
  designVersionId: bigId()
    .notNull()
    .references(() => designVersions.id),
  version: integer().notNull(),
  active: boolean().notNull().default(true),
  annotationEpoch: integer().notNull().default(0),
  revision: integer().notNull().default(0),
  codingsBasis: text(),
  newUnitsMessage: text(),
  distribution: jsonb().$type<Distribution>().notNull(),
  maxCoders: integer(),
  participantParam: jsonb().$type<ParticipantParam>(),
  selfSignUp: jsonb().$type<SelfSignUp>(),
  updated: timestamptz().notNull(),
});

/** Each deploy: its design version, what it changed, and the client (release and commit) it ran on. */
export const deploymentVersions = pgTable(
  "deployment_versions",
  {
    studyId: integer()
      .notNull()
      .references(() => studies.id, { onDelete: "cascade" }),
    version: integer().notNull(),
    designVersionId: bigId()
      .notNull()
      .references(() => designVersions.id),
    changes: jsonb().$type<DeploymentChanges>().notNull(),
    clientRelease: text().notNull(),
    clientCommit: text().notNull(),
    /** Who deployed it, and how (contracts `Via`); null: unknown (before this was recorded, or a deleted account or key). */
    deployedBy: integer().references(() => users.id, { onDelete: "set null" }),
    deployedVia: text().$type<Via>(),
    /** The API key it was deployed with (`key`, `mcp`): which assistant or script. */
    apiKeyId: integer().references(() => apiKeys.id, { onDelete: "set null" }),
    created: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "deployment_versions_pkey", columns: [t.studyId, t.version] }),
    check("deployment_versions_deployed_via_check", sql`${t.deployedVia} IN ('web', 'key', 'mcp')`),
  ],
);

/**
 * The study's history (docs/architecture.md "The study's history"): who
 * changed what, and how (contracts `Via`: the web client, an API key, an AI
 * assistant over MCP).
 * `what`: a stable action name (shared/studyChanges.ts); details: counts
 * and ids, never content (unit texts, names, email addresses). Written by
 * the middleware that sees every study write (researcher/events.ts).
 */
export const studyChanges = pgTable(
  "study_changes",
  {
    id: bigId().primaryKey().generatedAlwaysAsIdentity(),
    studyId: integer()
      .notNull()
      .references(() => studies.id, { onDelete: "cascade" }),
    at: timestamptz().notNull().defaultNow(),
    /** Who; null: a deleted account, or an imported study's (another server's user). */
    userId: integer().references(() => users.id, { onDelete: "set null" }),
    via: text().$type<Via>().notNull(),
    /** The API key (`key`, `mcp`): which script or assistant. */
    apiKeyId: integer().references(() => apiKeys.id, { onDelete: "set null" }),
    what: text().notNull(),
    details: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [
    index("study_changes_study").on(t.studyId, t.at, t.id),
    check("study_changes_via_check", sql`${t.via} IN ('web', 'key', 'mcp')`),
  ],
);

/**
 * Links: how coders come to a study (docs/coder-identity.md). A deployed
 * study has one active link (not retired; shared/links.ts `ensureLinks`);
 * researchers can revoke it. uses: the coders it started.
 */
export const links = pgTable(
  "links",
  {
    id: bigId().primaryKey().generatedAlwaysAsIdentity(),
    studyId: integer()
      .notNull()
      .references(() => studies.id, { onDelete: "cascade" }),
    label: text().notNull(),
    secret: text().notNull().unique("links_secret_key"),
    uses: integer().notNull().default(0),
    created: timestamptz().notNull().defaultNow(),
    revokedAt: timestamptz(),
    retiredAt: timestamptz(),
  },
  (t) => [index("links_study").on(t.studyId)],
);

/**
 * The recruiter page of a crowd (contracts recruiter.ts): read-only, for
 * whoever recruits its participants, reached by its secret. At most one
 * per study; turning it off deletes it.
 */
export const recruiterPages = pgTable("recruiter_pages", {
  studyId: integer()
    .primaryKey()
    .references(() => studies.id, { onDelete: "cascade" }),
  secret: text().notNull(),
  created: timestamptz().notNull().defaultNow(),
});
