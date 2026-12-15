import type { Context, Next } from "hono";
import {
  accountRoleAtLeast,
  AI_DATA_INFO,
  AI_LEVEL_INFO,
  aiScopesOf,
  type AccountRole,
  type ApiScope,
  type Role,
  type StudySecurity,
  type Via,
} from "@annotinder/contracts";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { roles, studies } from "../db/schema/index.js";
import { studyRole } from "../db/sql.js";
import { row as dbRow, type Db } from "../db/index.js";
import { HttpError } from "../shared/http.js";
import type { Env, Server } from "../context.js";
import { getCookie } from "hono/cookie";
import { ensureUser, studiesOutOfReach, userForKey } from "../shared/accounts.js";
import { isActivity, recordStepUp } from "../shared/sessions.js";
import { sessionUser } from "../shared/sessionTokens.js";
import { hasClientHeader } from "../runtime/session.js";
import { SESSION_COOKIE, stepUpUntil } from "./login.js";
import { bearerToken, idParam } from "../shared/request.js";
import { recordedAddress } from "../shared/clientAddress.js";

// Researcher authentication (docs/api/researcher.md).
//
// - Session cookie, after logging in (researcher/login.ts), with the
//   `x-annotinder: 1` header on every request: a cross-site form or image
//   can't send it, so it blocks CSRF.
// - API keys: `authorization: Bearer <key>` (shared/accounts.ts).
//
// Both identify a user (an identity at the login provider, docs/accounts.md);
// their role in a study and their account role (user, researcher, admin)
// come from `roles` (`studyRole()`, `accountRole()` in db/sql.ts).
// Researchers work without a second factor (the provider's,
// `OIDC_MFA_CLAIM`); server admin access needs one. API keys have no second
// factor: a key acts as a researcher at most, also an admin's (the admin API
// needs a web session), and never does sensitive actions
// (`requireSensitive`): those need a web session; outside a study with a
// recent login (step-up: `AUTH_STEP_UP_MAX_AGE`, and `AUTH_STEP_UP_IDLE`
// since that login or the last sensitive action; each one allowed renews
// it), in a study what the study asks (`requireStudySensitive`: a recent
// login, a second factor, both or neither).
// A server admin's sensitive actions need the admin role too, so a login
// with a second factor. A key has scopes (contracts `API_SCOPES`),
// may be limited to some studies, and may expire; in a study its scopes are
// also limited by the study (`scopesInStudy`), all on top of the user's role
// there (`requireStudyUser`, `requireResearcher`). A key's audience says
// where it works: MCP keys (made through OAuth for an AI assistant) only
// through the MCP endpoint (mcp/, `via: "mcp"`), which calls these routes
// internally; on the REST API they get 403 `wrong_audience`. API keys only here.
// - Development only (`devMode`, AUTH_DEV_MODE=1): plain
//   `x-dev-role` / `x-dev-email` headers (a registered user with that email),
//   checked against nothing but the study's roles, and `x-dev-account-role`
//   (default admin). A study without user roles lets any dev role through.
//   Never on a reachable server (index.ts: localhost only).

const ROLE_RANK: Record<Role, number> = { READ: 0, WRITE: 1, ADMIN: 2 };

/** Presence (researcher/presence.ts) is no activity of a login session: the client sends it on input, as it reports activity. */
const PRESENCE_PATH = /^\/api\/study\/\d+\/presence$/;

/** What still works in a suspended study besides reading: deleting it, or coders' data. */
const SUSPENDED_ALLOWED: { method: string; path: RegExp }[] = [
  { method: "DELETE", path: /^\/api\/study\/\d+$/ },
  { method: "POST", path: /^\/api\/study\/\d+\/coders\/delete$/ },
  { method: "POST", path: /^\/api\/study\/\d+\/sessions\/\d+\/deletion-request\/postpone$/ },
  // Presence changes nothing in the study
  { method: "POST", path: PRESENCE_PATH },
  { method: "DELETE", path: PRESENCE_PATH },
];

const allowedWhileSuspended = (c: Context) =>
  c.req.method === "GET" || SUSPENDED_ALLOWED.some((a) => a.method === c.req.method && a.path.test(c.req.path));

/** Who a researcher request is from. */
export interface Researcher {
  email: string;
  /** Their name at the login provider, for display only. */
  name: string | null;
  userId: number;
  /** What they may do on this server. */
  accountRole: AccountRole;
  /** How the request came in: the web client (a session, or development headers), an API key, or an MCP key through the MCP endpoint. */
  via: Via;
  /**
   * What a key allows (contracts `API_SCOPES`); in a study (`requireStudyUser`),
   * what it allows there (`scopesInStudy`). Null: everything the user's roles
   * allow (sessions, dev headers).
   */
  scopes: ApiScope[] | null;
  /** The studies a key may reach; null: every study the user has a role in (and sessions, dev headers). */
  studies: number[] | null;
  /** The client a key was made for through OAuth (an AI assistant, the R package), e.g. for "saved by". */
  client?: string;
  /** The API key the request came with (`key`, `mcp`). */
  keyId?: number;
  /**
   * The login used a second factor. Keys and development headers: true, as
   * nothing they may do needs one (keys are never admins and do no
   * sensitive actions, see above).
   */
  mfa: boolean;
  /** Sessions: when the provider authenticated the user, and the last sensitive action (step-up). */
  authTime: Date | null;
  stepUpAt: Date | null;
  /** Sessions: which one. */
  sessionId?: number;
  /** Development: the role the request claims (development headers), or that a key gets. */
  devRole?: Role;
  /** Development headers: no login or key behind the request. */
  devHeaders?: true;
  /** A server admin whose login had no second factor: they work as a researcher until they log in with one. */
  adminOff?: boolean;
}

/** Who a request is from: by API or MCP key, else by session, else (development) by headers; null if none. */
async function authenticate(c: Context, server: Server): Promise<Researcher | null> {
  const bearer = bearerToken(c);
  if (bearer) return byKey(c, server, bearer.trim());
  return (await bySession(c, server)) ?? (await byDevHeaders(c, server));
}

/** The researcher an API or MCP key acts for; null for an unknown, expired or revoked key. */
async function byKey(c: Context, server: Server, key: string): Promise<Researcher | null> {
  const user = await userForKey(server.db, key);
  if (!user) return null;
  // A key is no admin: an admin's key works as a researcher's
  const accountRole = user.role === "admin" || server.devMode ? "researcher" : user.role;
  // Set only by the MCP endpoint's internal calls (mcp/), never by a request from outside
  const via = (c.env as { mcp?: boolean } | undefined)?.mcp ? "mcp" : "key";
  // The MCP endpoint lets only MCP keys in (mcp/index.ts)
  if (user.audience === "mcp" && via !== "mcp")
    throw new HttpError(
      403,
      "This is an MCP key (an AI assistant's): it works only through /api/mcp. Use an API key here",
      "wrong_audience",
    );
  return {
    email: user.email,
    name: user.name,
    userId: user.id,
    accountRole,
    // Development (localhost only): a key works as the development headers do,
    // e.g. a key made on the consent page by dev@localhost, who has no roles
    // (a researcher, in every study without user roles); its scopes still apply
    ...(server.devMode ? { devRole: "ADMIN" as const } : {}),
    via,
    keyId: user.keyId,
    scopes: user.scopes,
    studies: user.studies,
    ...(user.client ? { client: user.client } : {}),
    mfa: true,
    authTime: null,
    stepUpAt: null,
  };
}

/** The researcher of the session cookie, on a request with the client header; null without a live session. */
async function bySession(c: Context, server: Server): Promise<Researcher | null> {
  const session = getCookie(c, SESSION_COOKIE);
  if (!session || !hasClientHeader(c)) return null;
  const active = isActivity(c.req.method) && !PRESENCE_PATH.test(c.req.path);
  const user = await sessionUser(server, session, { active, address: recordedAddress(c, server.trustProxy) });
  if (!user) return null;
  // Server admin access needs a login with a second factor (unless AUTH_INSECURE_DISABLE_2FA)
  const adminOff = user.role === "admin" && !user.mfa && !server.insecure.disable2fa;
  return {
    email: user.email,
    name: user.name,
    userId: user.id,
    accountRole: adminOff ? "researcher" : user.role,
    via: "web",
    scopes: null,
    studies: null,
    mfa: user.mfa,
    authTime: user.authTime,
    stepUpAt: user.stepUpAt,
    sessionId: user.sessionId,
    ...(adminOff ? { adminOff } : {}),
  };
}

/** Development mode only: the researcher the `x-dev-*` headers name; null without them. */
async function byDevHeaders(c: Context, server: Server): Promise<Researcher | null> {
  const devRole = c.req.header("x-dev-role") as Role | undefined;
  // Never from another website: with CORS open, any page the developer visits could send these headers
  const crossSite = c.req.header("sec-fetch-site") === "cross-site";
  if (!server.devMode || !devRole || !(devRole in ROLE_RANK) || crossSite) return null;
  const accountRole = (c.req.header("x-dev-account-role") as AccountRole | undefined) ?? "admin";
  const user = await ensureUser(server.db, c.req.header("x-dev-email") ?? "dev@localhost");
  return {
    email: user.email,
    name: user.name,
    userId: user.id,
    devRole,
    accountRole,
    via: "web",
    devHeaders: true,
    scopes: null,
    studies: null,
    mfa: true,
    authTime: null,
    stepUpAt: null,
  };
}

/**
 * Who the request is from, counted against that user's rate limit (429
 * `rate_limited` past it; docs/security.md "Rate limits"): whatever address
 * or key they come from, one user's requests are one count. Null without
 * (valid) credentials.
 */
async function authenticateCounted(c: Context, server: Server): Promise<Researcher | null> {
  const researcher = await authenticate(c, server);
  if (researcher) await server.rateLimiter?.count("researcher", researcher.userId);
  // A key's activity per day (shared/keyUsage.ts); through MCP, the MCP call counts once (mcp/index.ts)
  if (researcher?.via === "key" && researcher.keyId !== undefined)
    await server.keyUsage.record(researcher.keyId, {
      write: isActivity(c.req.method),
      address: recordedAddress(c, server.trustProxy),
    });
  return researcher;
}

/** The researcher's role in a study, if any. */
async function roleIn(server: Server, researcher: Researcher, studyId: number): Promise<Role | null> {
  const row = await dbRow<{ role: Role | null }>(
    server.db,
    sql`SELECT ${studyRole(studyId, researcher.userId)} AS role`,
  );
  if (!researcher.devRole) return row?.role ?? null;
  // Development: a study without user roles lets any role through; otherwise the
  // header can't claim more than was granted.
  if (!row?.role)
    return (await server.db.$count(roles, and(eq(roles.studyId, studyId), isNotNull(roles.userId)))) > 0
      ? null
      : researcher.devRole;
  // A key (development) has the role it was given
  if (!researcher.devHeaders) return row.role;
  return ROLE_RANK[row.role] < ROLE_RANK[researcher.devRole] ? null : researcher.devRole;
}

/**
 * Whether the request's credentials still give a role in the study: for a
 * request that lasts (the event stream, researcher/events.ts), asked again
 * now and then. Not counted against the rate limit, and no activity of a
 * session (only as a GET is).
 */
export async function stillStudyUser(server: Server, c: Context, studyId: number): Promise<boolean> {
  const researcher = await authenticate(c, server);
  const study = researcher ? await studyKeyLimits(server, studyId) : undefined;
  if (!researcher || !study || !reachesStudy(researcher, studyId)) return false;
  const scopes = scopesInStudy(researcher, study);
  if (scopes && !scopes.includes("studies:read")) return false;
  return (await roleIn(server, researcher, studyId)) !== null;
}

/** What a study lets keys do (docs/security.md "Keys"): API keys' scopes at most, and MCP keys' (its AI policy). */
type StudyKeyLimits = Pick<typeof studies.$inferSelect, "keyScopes" | "aiLevel" | "aiData">;

/** A study's suspension and key limits; undefined if there is no such study. */
async function studyKeyLimits(server: Server, studyId: number) {
  const [study] = await server.db
    .select({
      suspendedAt: studies.suspendedAt,
      keyScopes: studies.keyScopes,
      aiLevel: studies.aiLevel,
      aiData: studies.aiData,
    })
    .from(studies)
    .where(eq(studies.id, studyId));
  return study;
}

/** Whether a key may reach the study at all (its studies); sessions and dev headers do. */
const reachesStudy = (researcher: Researcher, studyId: number) =>
  !researcher.studies || researcher.studies.includes(studyId);

/** The most a key may use in a study: through MCP what the study's AI policy allows, else its `key_scopes`. */
const studyLimit = (researcher: Researcher, study: StudyKeyLimits) =>
  researcher.via === "mcp" ? aiScopesOf({ level: study.aiLevel, data: study.aiData }) : study.keyScopes;

/**
 * A key's scopes in a study (docs/security.md "Keys"): its own, within the
 * study's limit for its kind (`studyLimit`). Null (sessions, dev headers):
 * what the user's role allows. The role still limits what a key does.
 */
function scopesInStudy(researcher: Researcher, study: StudyKeyLimits): ApiScope[] | null {
  if (!researcher.scopes) return null;
  const limit = studyLimit(researcher, study);
  return researcher.scopes.filter((s) => limit.includes(s));
}

/** Checks what a key needs against what it may do in the study (403 `insufficient_scope`). */
function checkStudyScope(researcher: Researcher, study: StudyKeyLimits, need: ScopeNeed): void {
  const allowed = scopesInStudy(researcher, study);
  const missing = [need].flat().filter((s) => allowed && !allowed.includes(s));
  if (missing.length === 0) return;
  throw new HttpError(
    403,
    researcher.via === "mcp"
      ? aiPolicyRefusal(study, missing)
      : `This study doesn't let keys use ${missing.join(" and ")}`,
    "insufficient_scope",
  );
}

/** The AI policy setting (its label in the study's settings) that lets MCP keys use a scope. */
function aiSettingFor(scope: ApiScope): string {
  if (AI_LEVEL_INFO.design.scopes.includes(scope)) return AI_LEVEL_INFO.design.label;
  if (AI_LEVEL_INFO.deploy.scopes.includes(scope)) return AI_LEVEL_INFO.deploy.label;
  return Object.values(AI_DATA_INFO).find((d) => d.scope === scope)?.label ?? scope;
}

/**
 * Why an MCP key is refused in a study, in the words of the study's
 * settings, so the assistant can tell the researcher (not scope names,
 * which models took for something else: an archived or deleted study).
 */
function aiPolicyRefusal(study: StudyKeyLimits, missing: ApiScope[]): string {
  const where = `a study ADMIN can change that in the study's "API and MCP keys" settings`;
  if (study.aiLevel === "none")
    return `This study's AI policy is "${AI_LEVEL_INFO.none.label}": AI assistants can't use it; ${where}`;
  const settings = [...new Set(missing.map(aiSettingFor))].map((s) => `"${s}"`);
  return `This study's AI policy doesn't include ${settings.join(" and ")}: ${where}`;
}

/** Until when a researcher may do sensitive actions without signing in again; null: not now (docs/security.md "Step-up"). */
export function freshUntil(server: Server, researcher: Researcher): Date | null {
  if (researcher.devHeaders) return new Date(Date.now() + server.loginLimits.stepUpIdle * 1000);
  if (researcher.via !== "web") return null;
  return stepUpUntil(researcher, server.loginLimits);
}

/** What a sensitive action outside a study needs (an account's keys and access, server admin work): a recent login. */
const ACCOUNT_SECURITY: StudySecurity = { stepUp: true, secondFactor: false };

/**
 * Checks a sensitive action (creating or revoking API keys, deleting
 * answers or coders' data, deleting a study, changing a study's team or who is an
 * admin, allowing AI access to a study's data, letting API keys use more
 * scopes in a study, turning a study's security down):
 * never with an API key (403 `not_with_api_key`). `security` says what
 * else (docs/security.md "Step-up"): in a study, what the study asks
 * (`checkStudySensitive`); otherwise a recent login. A login with a
 * second factor (403 `second_factor_required`, unless
 * AUTH_INSECURE_DISABLE_2FA); a recent login (403 `step_up_required`):
 * the client logs in again with `?stepUp=1`, which then renews the
 * step-up's idle time (`within`: the transaction the action is done in,
 * if any). A server admin's also need the admin role, which needs a login
 * with a second factor (`requireResearcher`). Development headers pass.
 * Call after authentication.
 */
export async function checkSensitive(
  server: Server,
  researcher: Researcher,
  within: Db = server.db,
  security: StudySecurity = ACCOUNT_SECURITY,
): Promise<void> {
  if (researcher.via === "key" || researcher.via === "mcp")
    throw new HttpError(403, "This can't be done with an API key: use the web client", "not_with_api_key");
  if (security.secondFactor && !researcher.mfa && !server.insecure.disable2fa)
    throw new HttpError(
      403,
      "This study asks for a login with a second factor: sign in again with one",
      "second_factor_required",
    );
  if (!security.stepUp) return;
  if (!freshUntil(server, researcher))
    throw new HttpError(403, "Confirm it's you: sign in again to do this", "step_up_required");
  if (researcher.sessionId !== undefined) await recordStepUp(within, researcher.sessionId);
}

/** What a study's sensitive actions need (contracts `StudySecurity`). */
export async function studySecurity(db: Db, studyId: number): Promise<StudySecurity> {
  const [row] = await db
    .select({ stepUp: studies.stepUp, secondFactor: studies.secondFactor })
    .from(studies)
    .where(eq(studies.id, studyId));
  return row ?? ACCOUNT_SECURITY;
}

/** `checkSensitive` for a sensitive action in a study, with what the study asks. */
export async function checkStudySensitive(
  server: Server,
  researcher: Researcher,
  studyId: number,
  within: Db = server.db,
): Promise<void> {
  await checkSensitive(server, researcher, within, await studySecurity(within, studyId));
}

/** Refuses limiting a key to studies that don't exist or the user has no role in (400 `unknown_study`). */
export async function checkKeyStudies(
  server: Server,
  researcher: Researcher,
  ids: number[] | null | undefined,
): Promise<void> {
  const out = await studiesOutOfReach(server.db, researcher.userId, ids ?? [], { anyStudy: !!researcher.devRole });
  if (out.length) throw new HttpError(400, `You have no role in study ${out.join(", ")}`, "unknown_study");
}

/** Whether the request may use a scope (in a study: there); sessions and dev headers may. After authentication. */
export function mayUse(c: Context<Env>, scope: ApiScope): boolean {
  const { scopes } = c.get("researcher");
  return scopes === null || scopes.includes(scope);
}

/** Scopes a route needs from an API key: one, or all of several. */
export type ScopeNeed = ApiScope | ApiScope[];

/** What a route needs by its method, unless it says: reading `studies:read`, anything else `studies:write`. */
const defaultScope = (c: Context): ApiScope => (c.req.method === "GET" ? "studies:read" : "studies:write");

/** Checks an API key's scopes (403 `insufficient_scope`); sessions and dev headers pass. */
export function checkScope(researcher: Researcher, need: ScopeNeed): void {
  if (!researcher.scopes) return;
  const missing = [need].flat().filter((s) => !researcher.scopes!.includes(s));
  if (missing.length)
    throw new HttpError(403, `This API key lacks the scope ${missing.join(" and ")}`, "insufficient_scope");
}

/**
 * Middleware: web sessions and development headers only (403
 * `not_with_api_key` for API keys, also through MCP): what manages access
 * itself, such as a user's keys and sessions or a study's users. After an
 * authentication middleware.
 */
export async function webOnly(c: Context<Env>, next: Next) {
  if (c.get("researcher").via !== "web")
    throw new HttpError(403, "This can't be done with an API key: use the web client", "not_with_api_key");
  await next();
}

/** Middleware: `checkSensitive` for every request of the route (after an authentication middleware). */
export function requireSensitive(server: Server) {
  return async (c: Context<Env>, next: Next) => {
    await checkSensitive(server, c.get("researcher"));
    await next();
  };
}

/** Middleware: `checkStudySensitive` for every request of the route (after `requireStudyUser`). */
export function requireStudySensitive(server: Server) {
  return async (c: Context<Env>, next: Next) => {
    await checkStudySensitive(server, c.get("researcher"), c.get("studyId"));
    await next();
  };
}

/**
 * Middleware: an authenticated user (401 otherwise), as `researcher`; with
 * `role`, at least that account role (403). Researchers work without a
 * second factor; server admin access needs one (403 `mfa_required` for an
 * admin whose login had none). With `scope`, what an API key needs (403
 * `insufficient_scope`).
 */
export function requireResearcher(server: Server, { role, scope }: { role?: AccountRole; scope?: ScopeNeed } = {}) {
  return async (c: Context<Env>, next: Next) => {
    const researcher = await authenticateCounted(c, server);
    if (!researcher) return c.json({ error: "Unauthorized" }, 401);
    if (scope) checkScope(researcher, scope);
    if (role && !accountRoleAtLeast(researcher.accountRole, role)) {
      if (role === "admin" && researcher.adminOff)
        return c.json(
          {
            error: "Server admin access needs a login with a second factor: log in again with one",
            code: "mfa_required",
          },
          403,
        );
      return c.json({ error: `This needs a ${role} account`, code: `${role}_required` }, 403);
    }
    c.set("researcher", researcher);
    await next();
  };
}

/**
 * Middleware: an authenticated researcher with at least `minRole` in the study
 * of the `:studyId` path param. 401 without (valid) credentials; 404 for an
 * unknown study and for one the researcher has no role in (the same answer:
 * ids don't tell which studies exist); 403 with a role that is too low.
 * A key limited to other studies gets 404 too. A key also needs `scope`,
 * in the study (`scopesInStudy`): by default `studies:read` to read and
 * `studies:write` otherwise; routes with unit data need `units:read`, with
 * answers or links `results:read` (403 `insufficient_scope`). The route sees
 * the key's scopes in this study (`researcher.scopes`).
 */
export function requireStudyUser(server: Server, minRole: Role, scope?: ScopeNeed) {
  return async (c: Context<Env>, next: Next) => {
    const researcher = await authenticateCounted(c, server);
    if (!researcher) return c.json({ error: "Unauthorized" }, 401);
    const need = scope ?? defaultScope(c);
    checkScope(researcher, need);

    const studyId = idParam(c, "studyId");
    const study = await studyKeyLimits(server, studyId);
    const role = study && reachesStudy(researcher, studyId) ? await roleIn(server, researcher, studyId) : null;
    if (!role) return c.json({ error: "Study not found" }, 404);
    if (ROLE_RANK[role] < ROLE_RANK[minRole]) return c.json({ error: "Forbidden" }, 403);
    checkStudyScope(researcher, study!, need);
    // Suspended by a server admin: reading, and deleting data or the study, still work.
    if (study!.suspendedAt && !allowedWhileSuspended(c)) {
      return c.json(
        { error: "A server admin suspended this study: it can't be changed", code: "study_suspended" },
        403,
      );
    }
    c.set("researcher", { ...researcher, scopes: scopesInStudy(researcher, study!) });
    c.set("studyUser", { email: researcher.email, role });
    c.set("studyId", studyId);
    await next();
  };
}
