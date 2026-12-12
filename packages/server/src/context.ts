import type { Db } from "./db/index.js";
import type { Role } from "@annotinder/contracts";
import type { Deployments } from "./runtime/registry.js";
import type { Researcher } from "./researcher/auth.js";
import type { Oidc } from "./oidc.js";
import type { FileStore } from "./shared/files.js";
import type { TrustProxy } from "./shared/clientAddress.js";
import type { KeyUsage } from "./shared/keyUsage.js";
import type { RateLimiter } from "./shared/rateLimit.js";
import type { LoginLimits } from "./shared/sessions.js";
import type { SessionTokens } from "./shared/sessionTokens.js";
import type { StudyEvents } from "./shared/studyEvents.js";
import type { CoderEvents } from "./shared/coderEvents.js";
import type { StudyPresence } from "./shared/presence.js";
import type { StudyChangeNote } from "./shared/studyChanges.js";

/** What every endpoint gets (built in app.ts). */
export interface Server {
  db: Db;
  /** The runtimes of deployed studies and previews, in memory (runtime/registry.ts). */
  deployments: Deployments;
  /** Development mode (`AUTH_DEV_MODE`): development auth headers (researcher/auth.ts), on this machine only (index.ts refuses otherwise). */
  devMode: boolean;
  /**
   * Researcher login (researcher/login.ts); null when no provider is
   * configured. `previous`: the provider being moved away from
   * (`OIDC_PREVIOUS_*`), accepted until `until` (docs/accounts.md "Changing providers").
   * `tokens`: the providers' tokens kept with sessions, the session check
   * and revocation (shared/sessionTokens.ts).
   */
  login: {
    oidc: Oidc;
    publicUrl: string;
    /** The provider's account page, where users manage their account and set up a second factor (`OIDC_ACCOUNT_URL`). */
    accountUrl: string | null;
    previous: { oidc: Oidc; until: Date } | null;
    tokens: SessionTokens;
  } | null;
  /** Signs short-lived cookies, preview tokens and download links. */
  secret: string;
  /** Files the server keeps, e.g. results exports (shared/files.ts; `ANNOTINDER_FILES_DIR`). */
  files: FileStore;
  /** Emails that are admins on this server (`ANNOTINDER_ADMINS`), lowercased; admins can make more. */
  admins: readonly string[];
  /** How long logins and step-ups last (`AUTH_SESSION_*`, `AUTH_STEP_UP_*`; shared/sessions.ts). */
  loginLimits: LoginLimits;
  /**
   * Weaker security (the lab's Authentication standard, "Weaker security"):
   * `disable2fa` (`AUTH_INSECURE_DISABLE_2FA`): no second factor needed,
   * step-up only checks that the login is recent; `disableEmailVerification`
   * (`AUTH_INSECURE_DISABLE_EMAIL_VERIFICATION`): users whose provider didn't
   * confirm their address can log in. Never for sensitive data.
   */
  insecure: { disable2fa: boolean; disableEmailVerification: boolean };
  /** Counts requests against the rate limits (shared/rateLimit.ts); null: no limits (`ANNOTINDER_RATE_LIMITS=off`, tests). */
  rateLimiter: RateLimiter | null;
  /** What is in front of the server (`ANNOTINDER_TRUST_PROXY`): where client addresses come from (shared/clientAddress.ts). */
  trustProxy: TrustProxy;
  /** Keys' activity per day, counted in memory and written at most once a minute per key (shared/keyUsage.ts). */
  keyUsage: KeyUsage;
  /** What changed in which study, for the researcher pages' live updates (shared/studyEvents.ts). */
  studyEvents: StudyEvents;
  /** Who is at work in which study, on which page (shared/presence.ts). */
  presence: StudyPresence;
  /** What changed for which coders, for the coding screens' live updates, and who is coding now (shared/coderEvents.ts). */
  coderEvents: CoderEvents;
  /** Fetches an AI assistant's client metadata document (oauth.ts `fetchPublic`; tests replace it). */
  fetchClientMetadata: (url: string) => Promise<Response>;
}

/** Hono context variables, set by the auth middleware. */
export interface Env {
  Variables: {
    /** The request's id, as in its log line (shared/requestLog.ts). */
    requestId: string;
    studyId: number;
    /** Researcher API only (researcher/auth.ts). */
    researcher: Researcher;
    studyUser?: { email: string; role: Role };
    /** What a study write changed, for the study's history, as its handler says (shared/studyChanges.ts `noteChange`). */
    studyChanges?: StudyChangeNote[];
  };
}
