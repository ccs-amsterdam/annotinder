import { z } from "zod";
import { IdSchema } from "./common.js";
import { KeyUsageDaySchema } from "./logs.js";

// Researchers and their API keys (researcher API, docs/api/researcher.md).
// A researcher is a user, identified by their verified email; what they may
// do in a study is their role there (study users, study.ts). The researcher UI
// uses a session cookie from logging in (`/auth/login`, an OpenID Connect
// provider); scripts (R, Python) and other systems use a personal API key:
// `authorization: Bearer <key>`.

/**
 * What a user may do on this server (docs/accounts.md), apart from their
 * roles in studies: `user` codes and works on studies they were given a role in;
 * `researcher` also creates studies (within their limits); `admin` also manages
 * users, limits and registration. Each includes the ones before it.
 */
export const AccountRoleSchema = z.enum(["user", "researcher", "admin"]);
export type AccountRole = z.infer<typeof AccountRoleSchema>;

/** Whether `role` includes `min`, e.g. `accountRoleAtLeast(role, "researcher")`. */
export function accountRoleAtLeast(role: AccountRole, min: AccountRole): boolean {
  const rank = { user: 0, researcher: 1, admin: 2 };
  return rank[role] >= rank[min];
}

const limit = z.number().int().nonnegative().nullable().optional();

/**
 * Limits for a researcher: studies they own, units per study and in all their
 * studies, coders per study (and of those, coders who sign in), answer rows
 * per study. Missing or null: no limit.
 * They apply when something is created; nothing is deleted when they shrink.
 */
export const LimitsSchema = z.object({
  studies: limit,
  unitsPerStudy: limit,
  units: limit,
  codersPerStudy: limit,
  signInCodersPerStudy: limit,
  answersPerStudy: limit,
});
export type Limits = z.infer<typeof LimitsSchema>;

/** How much of their limits a researcher uses (studies they own). */
export const UsageSchema = z.object({ studies: z.number().int(), units: z.number().int() });
export type Usage = z.infer<typeof UsageSchema>;

/** `GET /me`: who the request is authenticated as. */
export const MeResponseSchema = z.object({
  email: z.string(),
  /** Their name at the login provider, for display only; null: none (show the email address). */
  name: z.string().nullable(),
  /**
   * The login provider's account page (`OIDC_ACCOUNT_URL`), where users
   * change their password, set up a second factor and sign out other
   * devices; null: none set (or development mode).
   */
  accountUrl: z.string().nullable(),
  role: AccountRoleSchema,
  /** Their limits (plan, domain and personal overrides together), and what they use. */
  limits: LimitsSchema,
  usage: UsageSchema,
  /** A request to become a researcher, if they made one that wasn't decided yet. */
  researcherRequest: z.object({ at: z.coerce.date() }).nullable(),
  /** Whether users may ask to become researchers here (else: an admin adds them). */
  canRequestResearcher: z.boolean(),
  /**
   * The second factor, which the login provider checks (docs/security.md).
   * Server admin access needs a login with one; everything else works
   * without.
   * - `enabled`: the server asks for it (false with `AUTH_INSECURE_DISABLE_2FA`);
   * - `used`: this login used one (they set one up at `accountUrl`);
   * - `adminOff`: a server admin whose login had none: admin access is off
   *   until they log in with one.
   */
  twoFactor: z.object({
    enabled: z.boolean(),
    used: z.boolean(),
    adminOff: z.boolean(),
  }),
  /**
   * Confirming it's them for sensitive actions (step-up, docs/security.md).
   * - `until`: until when sensitive actions work without signing in again
   *   or the PIN; each one moves it on, up to an hour (by default) after
   *   the login or the PIN; null: they confirm it's them now;
   * - `pin`: their PIN, instead of signing in again: `set`; `locked`: it
   *   stopped working after too many wrong tries, until the next sign-in;
   *   `declined`: they chose not to set one when asked (asked once).
   */
  stepUp: z.object({
    until: z.coerce.date().nullable(),
    pin: z.object({ set: z.boolean(), locked: z.boolean(), declined: z.boolean() }),
  }),
  /**
   * While the server moves to another login provider: this user hasn't
   * linked their login there yet (`/auth/login?link=1`), so they lose access
   * after the previous provider's end date (docs/accounts.md "Changing providers").
   */
  linkNeeded: z.boolean(),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

/** How many digits a PIN has at least (and at most `PIN_MAX_DIGITS`). */
export const PIN_MIN_DIGITS = 6;
export const PIN_MAX_DIGITS = 32;
/** Wrong PINs in a row before the PIN stops working, until the next sign-in. */
export const PIN_TRIES = 5;

/** A PIN: digits only, `PIN_MIN_DIGITS` at least. */
export const PinSchema = z
  .string()
  .regex(new RegExp(`^\\d{${PIN_MIN_DIGITS},${PIN_MAX_DIGITS}}$`), `A PIN is ${PIN_MIN_DIGITS} digits or more`);

/** `PUT /me/pin` (set or change it), `POST /me/pin/confirm` (step-up with it). */
export const PinWriteSchema = z.object({ pin: PinSchema });
export type PinWrite = z.infer<typeof PinWriteSchema>;

/** `POST /me/pin/confirm`: until when sensitive actions work now (as `MeResponse` `stepUp.until`). */
export const PinConfirmedSchema = z.object({ until: z.coerce.date() });
export type PinConfirmed = z.infer<typeof PinConfirmedSchema>;

/**
 * Confirms a deletion that can't be undone: what goes, typed out by the
 * person deleting it (an account's email address, a study's name). 400
 * `confirmation_mismatch` if it isn't that.
 */
export const ConfirmDeletionSchema = z.object({ confirm: z.string().max(512) });
export type ConfirmDeletion = z.infer<typeof ConfirmDeletionSchema>;

const StudyNameSchema = z.object({ id: z.number(), name: z.string() });

/**
 * `GET /me/deletion`, `GET /admin/users/:id/deletion`: what deleting an
 * account would do, for the dialog that asks to confirm it. An account can't
 * be deleted while `blocking` has studies or `lastAdmin` is true (409).
 */
export const AccountDeletionSchema = z.object({
  /** The address to type to confirm (`ConfirmDeletionSchema`). */
  email: z.string(),
  /** Studies deleted with the account, with all their data: those the user owns and nobody else has a role in. */
  studies: z.array(StudyNameSchema),
  /**
   * Studies that keep the account from being deleted, until the user (or a
   * server admin) sorts them out:
   * - `shared`: the user owns it and others have a role in it: delete the
   *   study, take the others' roles away, or have a server admin give it
   *   another owner;
   * - `last_admin`: someone else's study in which the user is the only
   *   ADMIN: give another user that role first.
   */
  blocking: z.array(StudyNameSchema.extend({ reason: z.enum(["shared", "last_admin"]) })),
  /** The server's only admin: another user must be made admin first. */
  lastAdmin: z.boolean(),
});
export type AccountDeletion = z.infer<typeof AccountDeletionSchema>;

/** `POST /me/researcher-request`: ask an admin to become a researcher. */
export const ResearcherRequestWriteSchema = z.object({ message: z.string().max(2000).default("") });
export type ResearcherRequestWrite = z.infer<typeof ResearcherRequestWriteSchema>;

/**
 * `GET /me/sessions`: one of the user's live login sessions (browsers they
 * are logged in on), to see and end (docs/security.md "The session").
 */
export const LoginSessionSchema = z.object({
  id: IdSchema,
  /** The browser at login, coarsely: "Firefox on Linux", "Safari on iPhone"; null: not recognized. */
  device: z.string().nullable(),
  created: z.coerce.date(),
  /** The user's last activity in it (written at most once a minute). */
  lastActive: z.coerce.date(),
  /** The session of this request: ended with Log out, not here. */
  current: z.boolean(),
  /** The login used a second factor. */
  mfa: z.boolean(),
  /** The client address at login (docs/security.md "Logs and retention"); null: not known. */
  address: z.string().nullable(),
});
export type LoginSession = z.infer<typeof LoginSessionSchema>;

/** `POST /me/sessions/end-others`: how many sessions ended. */
export const EndedSessionsSchema = z.object({ ended: z.number().int() });
export type EndedSessions = z.infer<typeof EndedSessionsSchema>;

/**
 * What a key may do (docs/security.md "Keys"), on top of the user's role in
 * each study and the study's own limit (`StudyKeySettings`), in tiers:
 * `studies:read`: studies, designs, overview, unit fields and counts, and
 * results metadata (agreement, progress per coder and per unit, counts of
 * closed answers), with coders by id and pseudonym only.
 * `studies:create`: create studies (also from examples, recipes, imports);
 * a key limited to studies reaches the ones it creates. `studies:write`:
 * save design drafts, add units and sets, change a study's settings.
 * `studies:deploy`: deploy, pause, resume. `units:read`: unit content
 * (texts, fields) wherever it appears: units, unit versions, previews, a
 * unit with its answers, the units' data in the results export.
 * `results:read`: the answers themselves (open text too), annotations,
 * links, the results export (with unit data only with `units:read`).
 * `coders:details`: coders' personal data (names, email addresses,
 * participant ids), with `results:read`; never for an MCP key. In a study,
 * an MCP key uses at most what the study's AI policy allows (aiPolicy.ts).
 */
export const API_SCOPES = [
  "studies:read",
  "studies:create",
  "studies:write",
  "studies:deploy",
  "units:read",
  "results:read",
  "coders:details",
] as const;
export const ApiScopeSchema = z.enum(API_SCOPES);
export type ApiScope = z.infer<typeof ApiScopeSchema>;

/** The scopes a study can limit (`StudyKeySettings.keyScopes`): all but creating studies, which is in none. */
export const STUDY_KEY_SCOPES = API_SCOPES.filter((s) => s !== "studies:create");

/** A key's scopes: at least one, and `coders:details` only with `results:read`. */
export const KeyScopesSchema = z
  .array(ApiScopeSchema)
  .min(1)
  .refine((scopes) => !scopes.includes("coders:details") || scopes.includes("results:read"), {
    message: "Coders' personal data (coders:details) needs results:read too",
  });

/**
 * Where a key works: `api`, the researcher API (made by hand, or through
 * OAuth for the resource `<public URL>/api`); `mcp`, only the MCP endpoint
 * `/api/mcp` (made through OAuth for the resource `<public URL>/api/mcp`).
 */
export const KEY_AUDIENCES = ["api", "mcp"] as const;
export const KeyAudienceSchema = z.enum(KEY_AUDIENCES);
export type KeyAudience = z.infer<typeof KeyAudienceSchema>;

/**
 * The studies a key may reach: their ids (at most these, and only while the
 * user has a role in them); null (or empty): every study the user has a role
 * in. A key limited to studies that creates a study (`studies:create`)
 * reaches the new one too: it is added to its list.
 */
export const KeyStudiesSchema = z.array(IdSchema).max(1000).nullable();

/** How long a key made by hand lasts, in days (null: until revoked). */
export const API_KEY_LIFETIMES = [30, 90, 365] as const;

/** `POST /me/keys`: an API key (for R, Python and other clients). */
export const ApiKeyWriteSchema = z.object({
  /** What the key is for, e.g. "laptop R scripts". */
  label: z.string().min(1).max(128),
  scopes: KeyScopesSchema,
  expiresInDays: z.union([z.literal(30), z.literal(90), z.literal(365)]).nullable(),
  /** Left out: every study. */
  studies: KeyStudiesSchema.optional(),
});
export type ApiKeyWrite = z.infer<typeof ApiKeyWriteSchema>;

/**
 * `PATCH /me/keys/:id`: a key's scopes and studies (left out: kept). A key
 * made through OAuth can only shrink (more needs a new consent, 403
 * `reconnect_required`); revoked and expired keys can't be changed (409
 * `key_inactive`).
 */
export const ApiKeyEditSchema = z.object({
  scopes: KeyScopesSchema.optional(),
  studies: KeyStudiesSchema.optional(),
});
export type ApiKeyEdit = z.infer<typeof ApiKeyEditSchema>;

/** A key as listed: never the key itself (the server stores only a hash). */
export const ApiKeyResponseSchema = z.object({
  id: IdSchema,
  label: z.string(),
  /** The key's first characters, to recognize it. */
  prefix: z.string(),
  scopes: z.array(ApiScopeSchema),
  /** The studies it may reach; null: every study its user has a role in. */
  studies: z.array(IdSchema).nullable(),
  /** Null: until revoked. */
  expiresAt: z.coerce.date().nullable(),
  /** Where it works: the researcher API, or only the MCP endpoint. */
  audience: KeyAudienceSchema,
  /** The application it was made for through OAuth; null for a key made by hand. */
  client: z.string().nullable(),
  created: z.coerce.date(),
  lastUsed: z.coerce.date().nullable(),
  revokedAt: z.coerce.date().nullable(),
});
export type ApiKeyResponse = z.infer<typeof ApiKeyResponseSchema>;

/**
 * `GET /me/keys`: a key with its activity of the last `KEY_USAGE_DAYS` days
 * (oldest first, a day without requests too), and the client address it
 * last came from (null: none in the last 90 days).
 */
export const ApiKeyListedSchema = ApiKeyResponseSchema.extend({
  usage: z.array(KeyUsageDaySchema),
  lastAddress: z.string().nullable(),
});
export type ApiKeyListed = z.infer<typeof ApiKeyListedSchema>;

/**
 * `GET /study/:id/keys` (ADMIN): an active key of a user with a role in the
 * study that reaches it, with its activity as `ApiKeyListed` (in all the
 * studies it reaches) but not its addresses: those are its owner's.
 */
export const StudyKeySchema = ApiKeyResponseSchema.omit({ revokedAt: true }).extend({
  email: z.string(),
  usage: z.array(KeyUsageDaySchema),
});
export type StudyKey = z.infer<typeof StudyKeySchema>;

/** `POST /me/keys` response: the key, shown this once. */
export const ApiKeyCreatedSchema = ApiKeyResponseSchema.extend({
  key: z.string(),
});
export type ApiKeyCreated = z.infer<typeof ApiKeyCreatedSchema>;

/**
 * `GET /auth/options` (no authentication): how researchers can sign in here.
 * `login`: the server has an OpenID Connect provider (`/auth/login`).
 * `devMode`: development mode (`AUTH_DEV_MODE`): development headers
 * (`x-dev-role`) instead of logging in, on this machine only.
 */
export const AuthOptionsSchema = z.object({
  login: z.boolean(),
  devMode: z.boolean(),
  /**
   * While the server moves to another login provider: the previous one can
   * still be used (`/auth/login?provider=previous`) until `until`
   * (docs/accounts.md "Changing providers"). Null otherwise.
   */
  previous: z.object({ until: z.coerce.date() }).nullable(),
  /** The login provider's account page (`OIDC_ACCOUNT_URL`), e.g. to confirm an email address; null: none set. */
  accountUrl: z.string().nullable(),
});
export type AuthOptions = z.infer<typeof AuthOptionsSchema>;

/**
 * `POST /auth/logout`: AnnoTinder's session has ended. `redirect`: where the
 * browser goes to end the login provider's session too (its
 * `end_session_endpoint`, OIDC RP-Initiated Logout), which then sends it
 * back to the server's home page; null when there is nothing to end there
 * (no such endpoint, no login with an ID token, no provider).
 */
export const LogoutResponseSchema = z.object({ redirect: z.string().nullable() });
export type LogoutResponse = z.infer<typeof LogoutResponseSchema>;

/** Why a login was refused, as `?loginError=` on the page the researcher returns to. */
export const LoginErrorSchema = z.enum([
  /** The provider didn't confirm the email address (unless `AUTH_INSECURE_DISABLE_EMAIL_VERIFICATION`). */
  "email_unverified",
  /** The provider sent no email address (the client lacks the `email` scope). */
  "email_missing",
  "blocked",
  "login_failed",
  /** A login for a sensitive action (step-up) that is not recent. */
  "step_up_failed",
  /** Linking a new login to this account failed: it belongs to another account, or nobody was logged in. */
  "link_failed",
]);
export type LoginError = z.infer<typeof LoginErrorSchema>;
