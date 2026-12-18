import { z } from "zod";
import { ClientVersionSchema } from "./version.js";
import { IdSchema } from "./common.js";
import { DeployIssueSchema } from "./deployIssues.js";
import { ViaSchema } from "./logs.js";
import { ParticipantParamSchema } from "./design/session.js";
import { SelfSignUpSchema } from "./study.js";

// Deploying a study (researcher API): which design version coders get, its status,
// and previews. The coder side is the coder API (endpoints/coder.ts).
// Everything is a draft until deployed (docs/architecture.md §8.4): a
// deployed version is a design version with a snapshot of the units and sets.

/** The draft's units compared with the deployed ones. */
export const UnitChangesSchema = z.object({
  added: z.number().int().nonnegative(),
  /** Removed units back in the study (they were deployed before). */
  restored: z.number().int().nonnegative(),
  /** Units with other content (a new version). */
  changed: z.number().int().nonnegative(),
  removed: z.number().int().nonnegative(),
  /** The sets differ. */
  sets: z.boolean(),
});
export type UnitChanges = z.infer<typeof UnitChangesSchema>;

/**
 * The Coders page's setup besides which units coders get (the
 * distribution, contracts distribution.ts): the most coders, a crowd's
 * participant id, a team's self sign-up. The study's (`StudyResponse`) is
 * the draft; deploying applies it, with the distribution
 * (`DeploymentWrite.distribution`), as the deployment's
 * (`DeploymentResponse.setup`).
 */
export const CodersSetupSchema = z.object({
  maxCoders: z.number().int().nullable(),
  participantParam: ParticipantParamSchema.nullable(),
  selfSignUp: SelfSignUpSchema.nullable(),
});
export type CodersSetup = z.infer<typeof CodersSetupSchema>;

/**
 * What a deployed version changed: the design version, the units (null:
 * kept), and the Coders setup (`distribution`: which units coders get, who
 * can join, the participant id, the most coders).
 */
export const DeploymentChangesSchema = z.object({
  design: z.boolean(),
  units: UnitChangesSchema.nullable(),
  distribution: z.boolean(),
});
export type DeploymentChanges = z.infer<typeof DeploymentChangesSchema>;

/** `GET /study/:studyId/deployment/versions`: the deployed versions, newest first. */
export const DeploymentVersionSchema = z.object({
  version: z.number().int().positive(),
  designVersionId: IdSchema,
  changes: DeploymentChangesSchema,
  /** The client this deployment ran on (release and commit), for reproducibility. */
  client: ClientVersionSchema,
  /** Who deployed it (their email address), and how (`Via`); null: unknown (older deploys, deleted accounts). */
  deployedBy: z.string().nullable(),
  deployedVia: ViaSchema.nullable(),
  /** The key's name to show: its assistant (OAuth) or else its label, for `key` and `mcp`. */
  keyName: z.string().nullable(),
  created: z.coerce.date(),
});
export type DeploymentVersion = z.infer<typeof DeploymentVersionSchema>;

/** `GET /study/:studyId/deployment/pending`: what deploying the drafts would change. */
export const PendingChangesSchema = z.object({
  /** The draft units against the deployed ones (all added when nothing is deployed). */
  units: UnitChangesSchema,
  /** The latest design version, if it isn't the deployed one. */
  designVersionId: IdSchema.nullable(),
  /**
   * The draft Coders setup differs from the deployed one (the Coders page:
   * which units coders get, who can join, the participant id, the most
   * coders). Always true when nothing is deployed.
   */
  distribution: z.boolean(),
});
export type PendingChanges = z.infer<typeof PendingChangesSchema>;

/** What returning coders who got new units are told by default (`DeploymentWrite.newUnitsMessage`). */
export const DEFAULT_NEW_UNITS_MESSAGE = "{n} new units were added for you.";

/** Researcher-facing: `PUT /study/:studyId/deployment`. */
export const DeploymentWriteSchema = z.object({
  /** The design version coders get (the deployed one: keep it). */
  designVersionId: IdSchema,
  /**
   * Deploy the draft units and sets too. Default false: keep the deployed
   * ones, so changing the design or pausing deploys no units by accident
   * (the first deploy always takes the draft's).
   */
  units: z.boolean().default(false),
  /**
   * Apply the draft Coders setup (the Coders page: which units coders get,
   * who can join, the participant id, the most coders) too. Default true.
   * false: keep the deployed one, the draft stays for a later deploy. The
   * first deploy always takes the draft's.
   */
  distribution: z.boolean().default(true),
  /** Set to false to stop handing out units (coders get a 409). */
  active: z.boolean().default(true),
  /**
   * What returning coders who got new units are told, once (`{n}`: how
   * many). null: nothing. Left out: unchanged (the first deploy:
   * `DEFAULT_NEW_UNITS_MESSAGE`).
   */
  newUnitsMessage: z.string().max(500).nullable().optional(),
  /**
   * The `token` of a dry run (`POST /study/:studyId/deployment/check`) with
   * the same body: deploy only what it showed (409 `deploy_changed`
   * otherwise, with the new plan). Required
   * through MCP, except to pause or resume.
   */
  confirm: z.string().max(200).optional(),
});
export type DeploymentWrite = z.infer<typeof DeploymentWriteSchema>;

/**
 * `POST /study/:studyId/deployment/check`: what a deploy with this body
 * would do, without doing it. `token`: confirms deploying exactly this
 * (`DeploymentWrite.confirm`), for `DEPLOY_TOKEN_MINUTES`; null with errors.
 */
export const DeploymentPlanSchema = z.object({
  designVersionId: IdSchema,
  /** What keeps it from being deployed. */
  errors: z.array(DeployIssueSchema),
  /** What the researcher should know before deploying (and agree to). */
  warnings: z.array(DeployIssueSchema),
  /** The study's first deploy. */
  firstDeploy: z.boolean(),
  /** What it changes: the design version, and the units (null: kept). */
  changes: DeploymentChangesSchema,
  /** The study's reopen time in effect (null: stays open); changed in its Settings. */
  reopenMinutes: z.number().int().nullable(),
  /** What returning coders who get new units are told. */
  newUnitsMessage: z.string().nullable(),
  token: z.string().nullable(),
});
export type DeploymentPlan = z.infer<typeof DeploymentPlanSchema>;

/** How long a dry run's token confirms a deploy. */
export const DEPLOY_TOKEN_MINUTES = 15;

export const DeploymentResponseSchema = DeploymentWriteSchema.omit({
  units: true,
  distribution: true,
  confirm: true,
}).extend({
  newUnitsMessage: z.string().nullable(),
  studyId: IdSchema,
  /** Bumped on every change. */
  version: z.number().int().positive(),
  updated: z.coerce.date(),
  /** The Coders setup coders and links get now (the study's is the draft). */
  setup: CodersSetupSchema,
  /**
   * Things the researcher should know about this deploy, e.g. that a loop
   * gained questions, which reopens units coders already finished.
   */
  warnings: z.array(DeployIssueSchema).optional(),
});
export type DeploymentResponse = z.infer<typeof DeploymentResponseSchema>;

/**
 * Researcher-facing: `POST /study/:studyId/annotations/reset`. Retires the live
 * values of these variables (e.g. all questions of a loop), optionally only
 * for some units or coders. Nothing is deleted: retired values stay for
 * analysis, and the units count as unfinished again.
 */
export const ResetAnnotationsSchema = z.object({
  variables: z.array(z.string()).min(1),
  unitIds: z.array(IdSchema).optional(),
  sessionIds: z.array(IdSchema).optional(),
});
export type ResetAnnotations = z.infer<typeof ResetAnnotationsSchema>;

/**
 * Progress of one source of units: a share of a loop's units, a test unit
 * type of a loop, or a queue of divided units (for every loop that goes
 * through its part: listed under the first where a coder draws from it).
 */
export const SourceStatusSchema = z.object({
  /** The unit loop's id. */
  loop: z.string(),
  /** How the loop is called (`loopTitle`): its label, or else its id. */
  title: z.string(),
  set: z.string(),
  /** `shared`: the coders divide the units (a queue); `own`: every coder codes all of them. */
  queue: z.enum(["own", "shared"]),
  totalUnits: z.number().int().nonnegative(),
  /**
   * A queue: units that have the coders they need (the least coders per
   * unit). Own: units every routed coder finished. Either: also the stopped
   * units (`stoppedUnits`).
   */
  completeUnits: z.number().int().nonnegative(),
  /**
   * A queue: units no new coder gets any more: the most coders per unit
   * coded them, or, without a most, they have the coders they need. Own: as
   * `completeUnits`. Either: also the stopped units.
   */
  fullUnits: z.number().int().nonnegative(),
  /** Units a “Stop unit if” item holds for (design/stop.ts): new coders don't get them. */
  stoppedUnits: z.number().int().nonnegative(),
  /** Units with at least one coding. */
  startedUnits: z.number().int().nonnegative(),
  /** A queue: units currently reserved for a coder. */
  leasedUnits: z.number().int().nonnegative(),
  codings: z.number().int().nonnegative(),
  /** Coders routed to this source. */
  coders: z.number().int().nonnegative(),
});

export const DeploymentStatusSchema = z.object({
  deploymentId: z.string(),
  version: z.number().int().positive(),
  active: z.boolean(),
  coders: z.number().int().nonnegative(),
  sources: z.array(SourceStatusSchema),
});
export type DeploymentStatus = z.infer<typeof DeploymentStatusSchema>;

/**
 * Researcher `POST /study/:studyId/deployment/preview`: a preview of the study's
 * latest design version (deployed or not), run as deployment `<publicId>.preview`.
 * Coders and answers stay in the server's memory; nothing is stored. The
 * client uses `token` like a link secret (`x-link-secret`).
 */
export const PreviewSessionSchema = z.object({
  deploymentId: z.string(),
  token: z.string(),
  expiresAt: z.coerce.date(),
});
export type PreviewSession = z.infer<typeof PreviewSessionSchema>;
