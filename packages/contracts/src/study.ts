import { z } from "zod";
import { IdSchema, RoleSchema, SafeNameSchema } from "./common.js";
import { ParticipantParamSchema } from "./design/session.js";
import { GroupBalanceSchema } from "./groups.js";
import { DistributionSchema } from "./distribution.js";
import { StudyKindSchema } from "./studyKind.js";
import { DomainSchema } from "./admin.js";

/** The reopen time of new studies (`reopenMinutes`): three hours. */
export const DEFAULT_REOPEN_MINUTES = 3 * 60;
/** The longest reopen time short of "always": a year. */
export const MAX_REOPEN_MINUTES = 365 * 24 * 60;

/** The longest time to finish after starting: a year. */
export const MAX_FINISH_MINUTES = 365 * 24 * 60;

/**
 * What a study's sensitive actions need besides a web session
 * (docs/security.md "Step-up"): exporting it, deleting it, deleting
 * answers or coders' data, changing its team, letting keys or AI assistants
 * do more in it. `stepUp`: a recent login (the researcher signs in again);
 * `secondFactor`: a login with a second factor. Set by the study's ADMINs.
 */
export const StudySecuritySchema = z.object({
  stepUp: z.boolean(),
  secondFactor: z.boolean(),
});
export type StudySecurity = z.infer<typeof StudySecuritySchema>;

/** A new study's security: nothing beyond a web session. */
export const DEFAULT_STUDY_SECURITY: StudySecurity = { stepUp: false, secondFactor: false };

/** Whether a change of a study's security turns something off (a sensitive action itself). */
export const lowersSecurity = (before: StudySecurity, after: StudySecurity): boolean =>
  (before.stepUp && !after.stepUp) || (before.secondFactor && !after.secondFactor);

/**
 * A team's self sign-up (docs/coder-identity.md §5): anyone who signs in on
 * the study's link and isn't a coder yet becomes one, if their verified
 * address is at `emailDomain` (null: any address). The study's `maxCoders`
 * counts them.
 */
export const SelfSignUpSchema = z.object({ emailDomain: DomainSchema.nullable() });
export type SelfSignUp = z.infer<typeof SelfSignUpSchema>;

/** A study's name, without spaces around it (deleting a study is confirmed by typing its name). */
export const StudyNameSchema = z.string().trim().min(1).max(256);

/** A study: the top-level entity, owning its designs, units, coders and answers (CONTRACTS.md). */
export const StudyWriteSchema = z.object({
  name: StudyNameSchema,
  /** Left out: a new study isn't archived; `PUT` keeps what it was. */
  archived: z.boolean().optional(),
  /**
   * How long coders can go back after finishing, in minutes (counted from
   * when they last finished). null: always, the session stays open (coders
   * who get new units later pick them up). Once the time is up, the coder
   * gets only what the end screen shows (docs/coder-identity.md §9). New
   * studies: three hours. Left out: unchanged.
   */
  reopenMinutes: z.number().int().min(0).max(MAX_REOPEN_MINUTES).nullable().optional(),
  /**
   * The time to finish (contracts session.ts `finishDeadline`): how long a
   * coder has after they start, in minutes. null: no limit. Left out:
   * unchanged. After it the coder can't go on (access `timed_out`); their
   * answers stay.
   */
  finishMinutes: z.number().int().min(1).max(MAX_FINISH_MINUTES).nullable().optional(),
  /** The date coders finish before, with `finishMinutes` the earlier counts. null: no limit. Left out: unchanged. */
  finishBy: z.coerce.date().nullable().optional(),
  /**
   * Deployment settings (docs/architecture.md §5): per name, the URL end
   * items with that `redirectSetting` send coders to, e.g. a panel's return
   * link, which differs per run. May contain `$var` and `$session`
   * references, like an end item's own URL. Left out: unchanged.
   */
  redirectUrls: z
    .record(
      SafeNameSchema,
      z
        .string()
        .max(2000)
        .regex(/^https?:\/\//, "A redirect URL starts with https:// (or http://)"),
    )
    .optional(),
  /*
   * The Coders setup (contracts `CodersSetup`): `maxCoders`,
   * `participantParam` and `selfSignUp` are drafts, like the distribution:
   * deploying applies them (`DeploymentWrite.distribution`; the deployed
   * ones are `DeploymentResponse.setup`). Before the first deploy the
   * draft's most coders counts for adding coders.
   */
  /**
   * The most coders the study takes: of a team, coders who sign in (adding
   * more is refused, and so is a self sign-up: the link says the study is
   * full); of a crowd, coders (then the link says the study is full).
   * null: no maximum. Left out: unchanged. A draft (see above).
   */
  maxCoders: z.number().int().positive().max(1_000_000).nullable().optional(),
  /**
   * A crowd's link carries a participant id (from this URL parameter; null:
   * it carries none). Only for a crowd (400 for a team). Left out:
   * unchanged. A draft (see above).
   */
  participantParam: ParticipantParamSchema.nullable().optional(),
  /** A team's self sign-up (null: off). Only for a team (400 for a crowd). Left out: unchanged. A draft (see above). */
  selfSignUp: SelfSignUpSchema.nullable().optional(),
  /**
   * The contact person (docs/coder-identity.md §2): a user with a role in
   * the study (400 `contact_without_role` otherwise), by user id. New
   * studies: their creator. Left out: unchanged.
   */
  contactUserId: IdSchema.optional(),
  /** A crowd shows the contact person's name and address to its coders (default on). Left out: unchanged. */
  showContact: z.boolean().optional(),
  /**
   * A crowd with several group sets: whether coders are balanced over each
   * group set's groups, or over their combinations (groups.ts). Left out:
   * unchanged.
   */
  groupBalance: GroupBalanceSchema.optional(),
  /**
   * What its sensitive actions need (`StudySecuritySchema`). New studies:
   * `DEFAULT_STUDY_SECURITY`. Left out: unchanged. Turning a part off is
   * itself a sensitive action, under the security before the change.
   */
  security: StudySecuritySchema.optional(),
});
export type StudyWrite = z.infer<typeof StudyWriteSchema>;

/**
 * Body of `PUT /study/:studyId`: the settings. Who the coders are (`kind`)
 * is fixed when the study is made (400): copy the study to change it.
 */
export const StudyUpdateSchema = StudyWriteSchema.extend({
  kind: z
    .never({ error: "Who the coders are (a team or a crowd) is fixed when the study is made: copy the study instead" })
    .optional(),
});

/**
 * Body of `POST /study`: a new study, with who its coders are (`kind`,
 * never changed), and how they get units (`distribution`; left out: a
 * team's units are assigned, a crowd gets all units; contracts
 * `defaultDistribution`), which changes later on the Coders page.
 */
export const StudyCreateSchema = StudyWriteSchema.extend({
  kind: StudyKindSchema,
  distribution: DistributionSchema.optional(),
});
export type StudyCreate = z.infer<typeof StudyCreateSchema>;

/**
 * Body of `POST /study/:studyId/copy`: a new study with what to copy of
 * this one (at least one): its latest design (`design`), and its units
 * with their columns with a role but coder sets (`units`; the copy has no
 * coders). Its name and who its coders are, as a new study.
 */
export const StudyCopySchema = z
  .object({
    name: StudyNameSchema,
    kind: StudyKindSchema,
    design: z.boolean(),
    units: z.boolean(),
  })
  .refine((c) => c.design || c.units, { message: "Copy the design, the units or both" });
export type StudyCopy = z.infer<typeof StudyCopySchema>;

/** How long a study's public id is. */
export const PUBLIC_STUDY_ID_LENGTH = 12;

/**
 * A study's public id: random, made when the study is made, never changed.
 * Coder links (`/code/<publicId>?link=…`) and the coder API
 * (`/d/<publicId>/…`) name the study by it, not by its sequential `id`
 * (which would let anyone count and probe studies). The researcher API
 * keeps `id`.
 */
export const PublicStudyIdSchema = z.string().regex(new RegExp(`^[a-z0-9]{${PUBLIC_STUDY_ID_LENGTH}}$`));

export const StudyResponseSchema = StudyWriteSchema.extend({
  archived: z.boolean(),
  /** Who the coders are: a team or a crowd (contracts studyKind.ts), never changed. */
  kind: StudyKindSchema,
  /** The draft Coders setup (`StudyWrite`); the deployed one is `DeploymentResponse.setup`. */
  maxCoders: z.number().int().nullable(),
  participantParam: ParticipantParamSchema.nullable(),
  selfSignUp: SelfSignUpSchema.nullable(),
  /** The contact person's user id; null: none (their account was deleted, or a study made without a user). */
  contactUserId: IdSchema.nullable(),
  showContact: z.boolean(),
  groupBalance: GroupBalanceSchema,
  id: IdSchema,
  publicId: PublicStudyIdSchema,
  created: z.coerce.date(),
  reopenMinutes: z.number().int().nullable(),
  finishMinutes: z.number().int().nullable(),
  finishBy: z.coerce.date().nullable(),
  redirectUrls: z.record(z.string(), z.string()),
  /** Set when a server admin suspended the study: no coding and no changes (reading and deleting data still work). */
  suspendedAt: z.coerce.date().nullable().optional(),
  /** The example the study was made from (`ExampleSummary.id`), if any. */
  origin: z.string().nullable().optional(),
  security: StudySecuritySchema,
});
export type StudyResponse = z.infer<typeof StudyResponseSchema>;

/**
 * An example study AnnoTinder ships (`GET /examples`): a design with units,
 * a link and sometimes example answers, to try and adapt
 * (docs/examples.md).
 */
export const ExampleSummarySchema = z.object({
  id: z.string(),
  category: z.string(),
  title: z.string(),
  /** What it shows. */
  description: z.string(),
  /** What to try with the study made from it. */
  tryThis: z.array(z.string()),
});
export type ExampleSummary = z.infer<typeof ExampleSummarySchema>;

/** Body of `POST /study/from-example`: which example, and the new study's name (default: the example's). */
export const StudyFromExampleSchema = z.object({
  example: z.string().min(1),
  name: StudyNameSchema.optional(),
});
export type StudyFromExample = z.infer<typeof StudyFromExampleSchema>;

/**
 * A "study user" manages the study (create/edit design versions, units, link
 * coders, ...). Distinct from a "coder", who annotates via a link/access
 * link (see coder.ts). Whole-resource replace via `PUT /study/:id/users`.
 */
export const StudyUserSchema = z.object({
  email: z.string().email(),
  role: RoleSchema,
  /** Writing: turn this user's role on again after the safeguards turned it off (`disabled`); its date counts from now. */
  restore: z.literal(true).optional(),
});
export type StudyUser = z.infer<typeof StudyUserSchema>;

/**
 * A study user as listed: `pending`: invited by email, not logged in yet
 * (their first login claims the role, within 3 months); `disabled`: the
 * safeguards turned the role off (an expired invitation, or a dormant user):
 * save it with `restore` to turn it on again.
 */
export const StudyUserResponseSchema = StudyUserSchema.omit({ restore: true }).extend({
  userId: IdSchema,
  /** Their name at the login provider (for display only); null: none, or not logged in yet. */
  name: z.string().nullable(),
  pending: z.boolean(),
  disabled: z.boolean(),
});
export type StudyUserResponse = z.infer<typeof StudyUserResponseSchema>;

export const StudyUsersWriteSchema = z.object({
  users: z.array(StudyUserSchema),
});
