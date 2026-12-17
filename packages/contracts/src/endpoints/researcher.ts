import { z } from "zod";
import {
  StudyCopySchema,
  StudyCreateSchema,
  StudyUpdateSchema,
  StudyResponseSchema,
  StudyUsersWriteSchema,
  StudyUserResponseSchema,
  ExampleSummarySchema,
  StudyFromExampleSchema,
} from "../study.js";
import { RecipeSchema } from "../recipe.js";
import { listResponse, SearchListQuerySchema } from "../paging.js";
import { DesignWriteSchema, DesignVersionSchema, DesignVersionMetaSchema } from "../design/designVersion.js";
import {
  UnitsCreateBodySchema,
  UnitsRestoreBodySchema,
  UnitMetaSchema,
  UnitPageSchema,
  UnitResponseSchema,
} from "../unit.js";
import { UnitFieldSchema, UnitsSpecSchema } from "../unitFields.js";
import { SetGroupResponseSchema, SetGroupWriteSchema, SetsFromColumnSchema } from "../sets.js";
import { DistributionResponseSchema, DistributionWriteSchema } from "../distribution.js";
import { AssignmentsImportSchema, CoderUnitsAssignSchema } from "../assignUnits.js";
import { DivideUnitsResultSchema, DivideUnitsSchema } from "../divideUnits.js";
import {
  CoderProgressSchema,
  CoderDeletionsQuerySchema,
  SessionsQuerySchema,
  CoderListSchema,
  CoderPatchSchema,
  ClaimLinkSchema,
  CoderResponseSchema,
  CodersCreateSchema,
  CodersUpdateSchema,
  CodersCreatedSchema,
  LinkResponseSchema,
  CoderDeletionSchema,
  DeleteCodersSchema,
  DeleteCodersResponseSchema,
  CoderUnitsSchema,
  DeletionSearchSchema,
  DeletionSearchResponseSchema,
} from "../coder.js";
import { StudyOverviewSchema } from "../overview.js";
import { ConnectionSchema, ConnectionTagsSchema } from "../connections.js";
import { RecruiterPageSchema } from "../recruiter.js";
import { PresenceLeaveSchema, PresenceWriteSchema, StudyEventSchema } from "../studyEvents.js";
import { AccountActivityPageSchema, LogPageQuerySchema, StudyHistorySchema } from "../logs.js";
import { OAuthApproveSchema, OAuthRedirectSchema, OAuthRequestInfoSchema } from "../oauth.js";
import { StudyKeySettingsSchema, StudyKeySettingsWriteSchema } from "../aiPolicy.js";
import {
  ResultsAgreementSchema,
  ResultsAnswersSchema,
  ResultsCodersSchema,
  ResultsExportSchema,
  ResultsUnitSchema,
  ResultsUnitsSchema,
} from "../results.js";
import {
  AccountDeletionSchema,
  ApiKeyCreatedSchema,
  ApiKeyListedSchema,
  ApiKeyResponseSchema,
  StudyKeySchema,
  ApiKeyWriteSchema,
  ApiKeyEditSchema,
  AuthOptionsSchema,
  ConfirmDeletionSchema,
  EndedSessionsSchema,
  LoginSessionSchema,
  LogoutResponseSchema,
  MeResponseSchema,
  ResearcherRequestWriteSchema,
} from "../account.js";
import {
  AnnotationPageSchema,
  AnnotationsQuerySchema,
  DeviceSchema,
  UnitVersionPageSchema,
  UnitVersionsQuerySchema,
} from "../annotations.js";
import {
  DeploymentWriteSchema,
  DeploymentPlanSchema,
  DeploymentResponseSchema,
  DeploymentStatusSchema,
  DeploymentVersionSchema,
  PendingChangesSchema,
  ResetAnnotationsSchema,
  PreviewSessionSchema,
} from "../deployment.js";

/**
 * The researcher API (docs/api/researcher.md): called by the client's
 * researcher UI (`ResearcherApi`), and by scripts (R, Python) and other
 * systems. Studies, design versions, units, their columns with a role, links, coder progress,
 * deployment.
 *
 * Path params are written as `:param`. A server hosts any number of studies;
 * per-study resources are routed under `/study/:studyId/...`.
 *
 * Authentication (account.ts): a session cookie from logging in (with the
 * `x-annotinder: 1` header, against CSRF), or `authorization: Bearer <API
 * key>`. What a user may do in a study is their role there (study users).
 * Logging in itself is a browser redirect, not a JSON endpoint:
 * `GET /auth/login?returnTo=<path>`.
 */
export const researcherEndpoints = {
  getAuthOptions: { method: "GET", path: "/auth/options", request: z.void(), response: AuthOptionsSchema },
  logout: { method: "POST", path: "/auth/logout", request: z.void(), response: LogoutResponseSchema },
  /**
   * The user is at work in the client (types, clicks) without making
   * requests: their session goes on (docs/security.md "The session"). 204;
   * 401 when the session has ended. Session cookie only.
   */
  reportActivity: { method: "POST", path: "/auth/activity", request: z.void(), response: z.void() },
  getMe: { method: "GET", path: "/me", request: z.void(), response: MeResponseSchema },
  /** What deleting the user's account would delete, and what keeps it from being deleted. */
  getAccountDeletion: { method: "GET", path: "/me/deletion", request: z.void(), response: AccountDeletionSchema },
  /**
   * Deletes the user's account, with the studies only they have a role in
   * (`getAccountDeletion`): their logins, roles, API keys and security log
   * go. Sensitive, as createApiKey; `confirm` is their email address. 409
   * `account_has_studies` or `last_admin` while something keeps it.
   */
  deleteAccount: { method: "DELETE", path: "/me", request: ConfirmDeletionSchema, response: z.void() },
  /** Ask an admin to become a researcher (when the server takes requests). Web session only (403 `not_with_api_key`). */
  requestResearcher: {
    method: "POST",
    path: "/me/researcher-request",
    request: ResearcherRequestWriteSchema,
    response: MeResponseSchema,
  },
  /**
   * The user's live login sessions (browsers), the latest activity first;
   * `current`: this one. Web session only: an API key gets 403
   * `not_with_api_key` here and in the two below.
   */
  /**
   * The user's connections (docs/coder-identity.md §5): coders and
   * researchers they share or shared a study with, with name and address
   * where they may see them, and their own private tags. Web session only
   * (403 `not_with_api_key`), never through MCP: personal data.
   */
  listConnections: { method: "GET", path: "/me/connections", request: z.void(), response: z.array(ConnectionSchema) },
  /** Replaces the user's own tags on a connection (404: not connected). Web session only. */
  putConnectionTags: {
    method: "PUT",
    path: "/me/connections/:userId/tags",
    request: ConnectionTagsSchema,
    response: ConnectionTagsSchema,
  },
  listLoginSessions: { method: "GET", path: "/me/sessions", request: z.void(), response: z.array(LoginSessionSchema) },
  /**
   * Ends one of the user's other sessions, and its login at the provider
   * (its refresh token is revoked). 404 for none of theirs; 409
   * `current_session` for this one (log out instead).
   */
  endLoginSession: { method: "DELETE", path: "/me/sessions/:id", request: z.void(), response: z.void() },
  /** Ends all the user's sessions but this one, as endLoginSession. */
  endOtherLoginSessions: {
    method: "POST",
    path: "/me/sessions/end-others",
    request: z.void(),
    response: EndedSessionsSchema,
  },
  /**
   * The user's recent account activity: their security log of the last
   * `ACCOUNT_ACTIVITY_DAYS` days, newest first, in pages. Web session only
   * (403 `not_with_api_key`), as the login sessions.
   */
  listAccountActivity: {
    method: "GET",
    path: "/me/activity",
    request: z.void(),
    query: LogPageQuerySchema,
    response: AccountActivityPageSchema,
  },
  /** Web session only (403 `not_with_api_key`), as the login sessions. With each key's activity per day. */
  listApiKeys: { method: "GET", path: "/me/keys", request: z.void(), response: z.array(ApiKeyListedSchema) },
  /** Sensitive (like deleting answers or admin roles): a web session with a recent login (step-up, 403 `step_up_required`), never an API key (403 `not_with_api_key`). */
  createApiKey: { method: "POST", path: "/me/keys", request: ApiKeyWriteSchema, response: ApiKeyCreatedSchema },
  /**
   * Web session only, the key's owner: its scopes and studies. Adding scopes
   * or studies is sensitive, as createApiKey, and only for an API key (an MCP
   * key only loses them: 403 `reconnect_required`); 409 `key_inactive` for a
   * revoked or expired key.
   */
  editApiKey: { method: "PATCH", path: "/me/keys/:id", request: ApiKeyEditSchema, response: ApiKeyResponseSchema },
  /** Sensitive, as createApiKey. */
  revokeApiKey: { method: "POST", path: "/me/keys/:id/revoke", request: z.void(), response: ApiKeyResponseSchema },

  /** The consent page (docs/api/mcp.md): an AI assistant's authorization request, 404 `request_expired` after 10 minutes. */
  getOAuthRequest: { method: "GET", path: "/oauth/requests/:id", request: z.void(), response: OAuthRequestInfoSchema },
  /** Sensitive, as createApiKey: the client gets a key (an AI assistant an MCP key) with these scopes and studies, for this long. */
  approveOAuthRequest: {
    method: "POST",
    path: "/oauth/requests/:id/approve",
    request: OAuthApproveSchema,
    response: OAuthRedirectSchema,
  },
  denyOAuthRequest: {
    method: "POST",
    path: "/oauth/requests/:id/deny",
    request: z.void(),
    response: OAuthRedirectSchema,
  },

  /** The studies the caller reaches, newest first; `q` finds them by name, or a number by id. */
  listStudies: {
    method: "GET",
    path: "/study",
    query: SearchListQuerySchema,
    request: z.void(),
    response: listResponse("studies", StudyResponseSchema),
  },
  createStudy: { method: "POST", path: "/study", request: StudyCreateSchema, response: StudyResponseSchema },
  listExamples: { method: "GET", path: "/examples", request: z.void(), response: z.array(ExampleSummarySchema) },
  /** A new study from an example: units, a deployed design, a link and example answers. */
  createStudyFromExample: {
    method: "POST",
    path: "/study/from-example",
    request: StudyFromExampleSchema,
    response: StudyResponseSchema,
  },
  /**
   * A new study with this study's latest design and/or its units (their
   * columns with a role, but coder sets: no coders), as a new study: its
   * own name, and who its coders are. Study READ; the caller makes studies.
   */
  copyStudy: { method: "POST", path: "/study/:id/copy", request: StudyCopySchema, response: StudyResponseSchema },
  /** A new study from a recipe (a design file, contracts `recipe.ts`): units, their columns with a role, a design (a draft unless `publish`; deploying makes its links). */
  createStudyFromRecipe: {
    method: "POST",
    path: "/study/from-recipe",
    request: RecipeSchema,
    response: StudyResponseSchema,
  },
  /**
   * A study export: the whole study (coders and answers included) as a gzipped
   * file (`StudyExportManifestSchema`). Study ADMIN, and sensitive (a step-up:
   * a recent login; never an API key): it holds coders' data.
   */
  exportStudy: { method: "GET", path: "/study/:id/export", request: z.void(), response: z.void() },
  /**
   * A new study from a study export (the request body: the file's bytes).
   * Query: `name` (else the exported one), `coders=false` (without coders
   * and their answers). Its migrations are applied first; ids are new, the
   * importer owns it. 201 with the study.
   */
  importStudy: { method: "POST", path: "/study/import", request: z.void(), response: StudyResponseSchema },
  getStudy: { method: "GET", path: "/study/:id", request: z.void(), response: StudyResponseSchema },
  updateStudy: { method: "PUT", path: "/study/:id", request: StudyUpdateSchema, response: StudyResponseSchema },
  /**
   * Deletes the study with all its data. Sensitive, as createApiKey; `confirm`
   * is the study's name, typed out (400 `confirmation_mismatch` otherwise).
   */
  deleteStudy: { method: "DELETE", path: "/study/:id", request: ConfirmDeletionSchema, response: z.void() },
  getStudyUsers: {
    method: "GET",
    path: "/study/:id/users",
    request: z.void(),
    response: z.array(StudyUserResponseSchema),
  },
  /** Web session only (403 `not_with_api_key`); giving or taking ADMIN is sensitive (step-up). */
  putStudyUsers: { method: "PUT", path: "/study/:id/users", request: StudyUsersWriteSchema, response: z.void() },
  /** ADMIN: the active API keys (scripts, AI assistants) of the study's users: they reach this study. Never the keys themselves. */
  listStudyKeys: { method: "GET", path: "/study/:id/keys", request: z.void(), response: z.array(StudyKeySchema) },
  /** The study's history (who changed what, and how), newest first, in pages. READ; a key needs `studies:read`. */
  getStudyHistory: {
    method: "GET",
    path: "/study/:id/history",
    request: z.void(),
    query: LogPageQuerySchema,
    response: StudyHistorySchema,
  },
  /** ADMIN: what keys may do in the study, and whether MCP keys may read its data. */
  getStudyKeySettings: {
    method: "GET",
    path: "/study/:id/key-settings",
    request: z.void(),
    response: StudyKeySettingsSchema,
  },
  /** ADMIN, web session only (403 `not_with_api_key`). */
  putStudyKeySettings: {
    method: "PUT",
    path: "/study/:id/key-settings",
    request: StudyKeySettingsWriteSchema,
    response: StudyKeySettingsSchema,
  },

  listDesignVersions: {
    method: "GET",
    path: "/study/:studyId/design",
    request: z.void(),
    response: listResponse("versions", DesignVersionMetaSchema),
  },
  getDesignVersion: {
    method: "GET",
    path: "/study/:studyId/design/:id",
    request: z.void(),
    response: DesignVersionSchema,
  },
  createDesignVersion: {
    method: "POST",
    path: "/study/:studyId/design",
    request: DesignWriteSchema,
    response: DesignVersionSchema,
  },
  updateDesignVersion: {
    method: "PUT",
    path: "/study/:studyId/design/:id",
    request: DesignWriteSchema,
    response: DesignVersionSchema,
  },
  deleteDesignVersion: { method: "DELETE", path: "/study/:studyId/design/:id", request: z.void(), response: z.void() },

  /** Query `removed=true`: the removed units instead of the draft's. */
  listUnits: {
    method: "GET",
    path: "/study/:studyId/units",
    request: z.void(),
    response: listResponse("units", UnitMetaSchema),
  },
  /** Static paths: a server must match these before `/units/:id`. */
  getUnitFields: {
    method: "GET",
    path: "/study/:studyId/units/fields",
    request: z.void(),
    response: z.array(UnitFieldSchema),
  },
  /**
   * Replaces the draft design's unit fields (docs/architecture.md §8.4):
   * declare, retype (the units' values must fit), describe, or remove
   * fields the design doesn't use (their values leave the draft units).
   */
  putUnitFields: {
    method: "PUT",
    path: "/study/:studyId/units/fields",
    request: UnitsSpecSchema,
    response: z.array(UnitFieldSchema),
  },
  /**
   * Query: `offset`, `limit` (max 200), `column` (a set column) with `set` (that set's units, in its order),
   * and `filter` (JSON, `UnitFilterSchema`: the units whose columns meet every condition);
   * `removed=true`: the removed units (with `filter`, not `column`).
   */
  listUnitPage: { method: "GET", path: "/study/:studyId/units/page", request: z.void(), response: UnitPageSchema },
  getUnit: { method: "GET", path: "/study/:studyId/units/:id", request: z.void(), response: UnitResponseSchema },
  createUnits: {
    method: "POST",
    path: "/study/:studyId/units",
    request: UnitsCreateBodySchema,
    response: z.array(UnitResponseSchema),
  },
  /** Deletes a unit nobody coded that isn't deployed; removes a coded or deployed one (`restoreUnits` puts it back). */
  deleteUnit: { method: "DELETE", path: "/study/:studyId/units/:id", request: z.void(), response: z.void() },
  /** Puts removed units back in the draft, with their last content; not their sets. */
  restoreUnits: {
    method: "POST",
    path: "/study/:studyId/units/restore",
    request: UnitsRestoreBodySchema,
    response: z.array(UnitResponseSchema),
  },

  /** The draft's set columns (with a role: `coder_set`, `part_set`, `test_set`; a crowd's group sets), each with its sets in order; `?live=true`: the deployed ones. */
  listSetGroups: {
    method: "GET",
    path: "/study/:studyId/sets",
    request: z.void(),
    response: z.array(SetGroupResponseSchema),
  },
  /**
   * Makes or replaces a set column (`:group`: its name), its sets. `test_set` takes only `overlap`,
   * `practice` and `check`, one per unit.
   */
  putSetGroup: {
    method: "PUT",
    path: "/study/:studyId/sets/:group",
    request: SetGroupWriteSchema,
    response: SetGroupResponseSchema,
  },
  /**
   * Makes or replaces a set column from a unit field: each of its values a set (contracts `setsFromColumn`),
   * and the field leaves the units' data (409 while the deployed or draft design uses it). `coder_set`'s
   * values name coders by id or email address (400 `unknown_coders`, with `coders`, for those the study
   * doesn't have).
   */
  putSetGroupFromColumn: {
    method: "POST",
    path: "/study/:studyId/sets/:group/from-column",
    request: SetsFromColumnSchema,
    response: SetGroupResponseSchema,
  },
  /**
   * Divides units (all, by id, or a filter's) over sets of a column (contracts divideUnits.ts): a part set,
   * a crowd's group set, or the coders of `coder_set` (a team whose draft says the researchers assign the
   * units: 409 `not_assigning` otherwise; never past the coders per unit). Optionally ordered and stratified
   * by columns. The units divided leave the column's other sets; the rest stays.
   */
  divideUnits: {
    method: "POST",
    path: "/study/:studyId/sets/:group/divide",
    request: DivideUnitsSchema,
    response: DivideUnitsResultSchema,
  },
  deleteSetGroup: { method: "DELETE", path: "/study/:studyId/sets/:group", request: z.void(), response: z.void() },

  /**
   * Which units coders get (one way: all units, their own units, or divided): the draft (what deploying
   * applies), and the deployed one.
   */
  getDistribution: {
    method: "GET",
    path: "/study/:studyId/distribution",
    request: z.void(),
    response: DistributionResponseSchema,
  },
  /**
   * Saves the draft distribution; deploying applies it. A way the study's
   * kind doesn't have: 400 (contracts `distributionProblem`).
   */
  putDistribution: {
    method: "PUT",
    path: "/study/:studyId/distribution",
    request: DistributionWriteSchema,
    response: DistributionResponseSchema,
  },

  /**
   * The study's coders by id, with their pseudo-IDs and units; `?signedIn=true|false` for those who sign in or
   * those who joined by the link; `?details=true` also their names, email addresses and participant ids (personal data: 403 for who
   * may not see it).
   */
  listCoders: {
    method: "GET",
    path: "/study/:studyId/coders",
    request: z.void(),
    response: CoderListSchema,
  },
  /** Creates a team's coders by email address, each with a name or without (WRITE; 400 for a crowd); returns them with their new ids. */
  createCoders: {
    method: "POST",
    path: "/study/:studyId/coders",
    request: CodersCreateSchema,
    response: CodersCreatedSchema,
  },
  /** Blocks or unblocks these coders, or sets their own most units (WRITE). Applies at once. Returns them as they are now. */
  updateCoders: {
    method: "POST",
    path: "/study/:studyId/coders/update",
    request: CodersUpdateSchema,
    response: CodersCreatedSchema,
  },
  /** Changes a coder's name, email address or pseudo-ID, by their id (WRITE); the id never changes. */
  updateCoder: {
    method: "PATCH",
    path: "/study/:studyId/coders/:coder",
    request: CoderPatchSchema,
    response: CoderResponseSchema,
  },
  /**
   * A new claim link for a team's coder not linked to an account (WRITE,
   * and coders' details; never an AI assistant's): replaces their earlier
   * one (409 for a coder linked to an account; 400 for a crowd's).
   */
  makeClaimLink: {
    method: "POST",
    path: "/study/:studyId/coders/:coder/claim-link",
    request: z.void(),
    response: ClaimLinkSchema,
  },
  /** The coder sessions with their progress, newest first. */
  listSessions: {
    method: "GET",
    path: "/study/:studyId/sessions",
    query: SessionsQuerySchema,
    request: z.void(),
    response: listResponse("sessions", CoderProgressSchema),
  },
  /**
   * Adds units to coders or takes uncoded units away (WRITE), in the draft's coder set, all or nothing: a team
   * whose draft says the researchers assign the units (`own`); a unit gets no more coders than its coders per
   * unit (assignUnits.ts). 409 when a change doesn't fit; 204 when done.
   */
  assignCoderUnits: {
    method: "POST",
    path: "/study/:studyId/coders/assign",
    request: CoderUnitsAssignSchema,
    response: z.void(),
  },
  /**
   * "Import assignments" (WRITE): rows of unit id, coder email address and optionally order; replaces the
   * draft's coder set. 400 `unknown_coders` (with `coders`) for addresses without a coder who signs in,
   * 400 for unknown unit ids; 204 when done.
   */
  importAssignments: {
    method: "POST",
    path: "/study/:studyId/coders/assignments",
    request: AssignmentsImportSchema,
    response: z.void(),
  },
  /** Per coder id: the units they answered, and the ones they were sent but didn't answer (coders.ts). */
  listCoderUnits: {
    method: "GET",
    path: "/study/:studyId/coders/units",
    request: z.void(),
    response: CoderUnitsSchema,
  },
  /**
   * Deletes sessions and all their answers for good (e.g. a coder withdrew), by session id or coder id; by
   * coder id the coder too (ADMIN). `participantIds`: what the deletion log keeps of their participant ids.
   */
  deleteCoders: {
    method: "POST",
    path: "/study/:studyId/coders/delete",
    request: DeleteCodersSchema,
    response: DeleteCodersResponseSchema,
  },
  /** Deletes later: the coder's request to delete their answers stays, but is no longer brought up (ADMIN). */
  postponeDeletion: {
    method: "POST",
    path: "/study/:studyId/sessions/:id/deletion-request/postpone",
    request: z.void(),
    response: z.void(),
  },
  /** The study's deletion log: coders whose data was deleted, newest first. */
  listCoderDeletions: {
    method: "GET",
    path: "/study/:studyId/coders/deletions",
    query: CoderDeletionsQuerySchema,
    request: z.void(),
    response: listResponse("deletions", CoderDeletionSchema),
  },
  /** Which of these participant ids were deleted, and when: found by the id kept in the log, or by its hash. */
  searchCoderDeletions: {
    method: "POST",
    path: "/study/:studyId/coders/deletions/search",
    request: DeletionSearchSchema,
    response: DeletionSearchResponseSchema,
  },
  listLinks: {
    method: "GET",
    path: "/study/:studyId/links",
    request: z.void(),
    response: listResponse("links", LinkResponseSchema),
  },
  /** No new coders from this link (coders who started keep working); a redeploy keeps it revoked. Undone by `reopenLink`. */
  revokeLink: {
    method: "POST",
    path: "/study/:studyId/links/:id/revoke",
    request: z.void(),
    response: LinkResponseSchema,
  },
  /** A revoked link takes new coders again. */
  reopenLink: {
    method: "POST",
    path: "/study/:studyId/links/:id/reopen",
    request: z.void(),
    response: LinkResponseSchema,
  },
  /** A new secret for a link (the old link stops working; coders who started keep their sessions). */
  renewLinkSecret: {
    method: "POST",
    path: "/study/:studyId/links/:id/secret",
    request: z.void(),
    response: LinkResponseSchema,
  },
  /** The study's recruiter page (contracts recruiter.ts): its secret; null when it has none. */
  getRecruiterPage: {
    method: "GET",
    path: "/study/:studyId/recruiter",
    request: z.void(),
    response: RecruiterPageSchema.nullable(),
  },
  /** Makes the recruiter page (only for a crowd; 409 `no_link_join` otherwise); one that exists stays as it is. */
  createRecruiterPage: {
    method: "POST",
    path: "/study/:studyId/recruiter",
    request: z.void(),
    response: RecruiterPageSchema,
  },
  /** A new secret for the recruiter page: the old address stops working. 404 without a page. */
  renewRecruiterSecret: {
    method: "POST",
    path: "/study/:studyId/recruiter/secret",
    request: z.void(),
    response: RecruiterPageSchema,
  },
  /** Turns the recruiter page off: its address stops working. 204. */
  deleteRecruiterPage: {
    method: "DELETE",
    path: "/study/:studyId/recruiter",
    request: z.void(),
    response: z.void(),
  },
  getOverview: { method: "GET", path: "/study/:studyId/overview", request: z.void(), response: StudyOverviewSchema },
  /**
   * Live updates (Server-Sent Events, `text/event-stream`): an event
   * `changed` (`response`, as its data) whenever something in the study
   * changes, whoever changed it. Not JSON: read as a stream.
   */
  studyEvents: { method: "GET", path: "/study/:studyId/events", request: z.void(), response: StudyEventSchema },
  /**
   * Presence: the researcher is at work on this page of the study (web
   * sessions only; the client sends it on their input, at most every 45 s).
   * The study's streams get a `presence` event when who or where changes.
   */
  reportPresence: {
    method: "POST",
    path: "/study/:studyId/presence",
    request: PresenceWriteSchema,
    response: z.void(),
  },
  /** Presence: the researcher's tab left the study's pages. */
  leavePresence: {
    method: "DELETE",
    path: "/study/:studyId/presence",
    request: PresenceLeaveSchema,
    response: z.void(),
  },

  // Deploying a study: which design version coders get (docs/architecture.md).
  getDeployment: {
    method: "GET",
    path: "/study/:studyId/deployment",
    request: z.void(),
    response: DeploymentResponseSchema.nullable(),
  },
  putDeployment: {
    method: "PUT",
    path: "/study/:studyId/deployment",
    request: DeploymentWriteSchema,
    response: DeploymentResponseSchema,
  },
  /** A dry run of putDeployment: its errors, warnings and changes, and a token that confirms it. */
  checkDeployment: {
    method: "POST",
    path: "/study/:studyId/deployment/check",
    request: DeploymentWriteSchema,
    response: DeploymentPlanSchema,
  },
  /** What deploying the drafts would change (docs/architecture.md §8.4). */
  getPendingChanges: {
    method: "GET",
    path: "/study/:studyId/deployment/pending",
    request: z.void(),
    response: PendingChangesSchema,
  },
  /** The deployed versions, newest first. */
  listDeploymentVersions: {
    method: "GET",
    path: "/study/:studyId/deployment/versions",
    request: z.void(),
    response: z.array(DeploymentVersionSchema),
  },
  getDeploymentStatus: {
    method: "GET",
    path: "/study/:studyId/deployment/status",
    request: z.void(),
    response: DeploymentStatusSchema,
  },
  /** A preview of the latest design with the study's units: an API key needs `units:read` too. */
  createPreview: {
    method: "POST",
    path: "/study/:studyId/deployment/preview",
    request: z.void(),
    response: PreviewSessionSchema,
  },
  /** Annotations, a page at a time (annotations.ts). */
  listAnnotations: {
    method: "GET",
    path: "/study/:studyId/annotations",
    query: AnnotationsQuerySchema,
    request: z.void(),
    response: AnnotationPageSchema,
  },
  /** Units as coders saw them, a page at a time (oldest first). */
  listUnitVersions: {
    method: "GET",
    path: "/study/:studyId/unit-versions",
    query: UnitVersionsQuerySchema,
    request: z.void(),
    response: UnitVersionPageSchema,
  },
  /** How coders answered each question so far (results.ts). */
  getResultsAnswers: {
    method: "GET",
    path: "/study/:studyId/results/answers",
    request: z.void(),
    response: ResultsAnswersSchema,
  },
  /** Agreement per unit-loop question so far (results.ts). */
  getResultsAgreement: {
    method: "GET",
    path: "/study/:studyId/results/agreement",
    request: z.void(),
    response: ResultsAgreementSchema,
  },
  /** Units two or more coders answered, most disagreement first (results.ts). */
  listResultUnits: {
    method: "GET",
    path: "/study/:studyId/results/units",
    request: z.void(),
    response: ResultsUnitsSchema,
  },
  /** One unit as its coders saw it, with their answers (results.ts). */
  getResultUnit: {
    method: "GET",
    path: "/study/:studyId/results/units/:unitId",
    request: z.void(),
    response: ResultsUnitSchema,
  },
  /** A link to the study's raw export, written now or reused if nothing changed (results.ts). */
  exportResults: {
    method: "POST",
    path: "/study/:studyId/results/export",
    request: z.void(),
    response: ResultsExportSchema,
  },
  /** Per coder session: units, time per unit, practice tries (results.ts). */
  listResultCoders: {
    method: "GET",
    path: "/study/:studyId/results/coders",
    request: z.void(),
    response: ResultsCodersSchema,
  },
  /** The devices coders used, for the export (`deviceId` on annotations). */
  listDevices: {
    method: "GET",
    path: "/study/:studyId/devices",
    request: z.void(),
    response: listResponse("devices", DeviceSchema),
  },
  resetAnnotations: {
    method: "POST",
    path: "/study/:studyId/annotations/reset",
    request: ResetAnnotationsSchema,
    response: z.object({ retired: z.number().int().nonnegative() }),
  },
} as const;

export type ResearcherEndpointName = keyof typeof researcherEndpoints;
