import { Hono, type Context } from "hono";
import { deleteCookie } from "hono/cookie";
import {
  ApiKeyEditSchema,
  ApiKeyWriteSchema,
  ConfirmDeletionSchema,
  ConnectionTagsSchema,
  LogPageQuerySchema,
  ResearcherRequestWriteSchema,
  type MeResponse,
  type SecurityEvent,
} from "@annotinder/contracts";
import type { Server, Env } from "../context.js";
import { and, eq, isNull, sql } from "drizzle-orm";
import { identities, researcherRequests } from "../db/schema/index.js";
import { checkKeyStudies, checkSensitive, freshUntil, requireResearcher, requireSensitive, webOnly } from "./auth.js";
import { HttpError } from "../shared/http.js";
import {
  accountDeletion,
  apiKeyOf,
  createApiKey,
  deleteAccount,
  editedKey,
  effectiveLimits,
  getSettings,
  listApiKeys,
  revokeApiKey,
  updateApiKey,
  usage,
} from "../shared/accounts.js";
import { connectionsOf, setConnectionTags } from "../shared/connections.js";
import { endOtherUserSessions, endUserSession, listUserSessions } from "../shared/sessions.js";
import { SESSION_COOKIE } from "./login.js";
import { idParam, parseJson, parseQuery } from "../shared/request.js";
import { forgetDeletedStudy } from "../shared/studies.js";
import { accountActivity, securityLog } from "../shared/securityLog.js";
import { recordedAddress } from "../shared/clientAddress.js";

/**
 * The authenticated user: their account (role, limits), becoming a
 * researcher, deleting it, their login sessions and their API keys.
 */
export function me(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();
  const signedIn = requireResearcher(server);

  /** The user behind the request. */
  const userId = (c: Context<Env>) => c.get("researcher").userId;
  /** Records a security event of the user, with the request's client address. */
  const log = (c: Context<Env>, event: SecurityEvent, details: Record<string, unknown>) =>
    securityLog(db, userId(c), event, details, recordedAddress(c, server.trustProxy));

  /** While moving to another provider: the user has no identity at the current one yet. */
  async function linkNeeded(id: number): Promise<boolean> {
    const login = server.login;
    if (!login?.previous || Date.now() >= login.previous.until.getTime()) return false;
    const current = login.oidc.issuer.replace(/\/+$/, "");
    return (
      (await db.$count(identities, and(eq(identities.userId, id), sql`rtrim(${identities.iss}, '/') = ${current}`))) ===
      0
    );
  }

  async function meResponse(c: Context<Env>): Promise<MeResponse> {
    const researcher = c.get("researcher");
    const id = userId(c);
    const [request] = await db
      .select({ at: researcherRequests.at })
      .from(researcherRequests)
      .where(and(eq(researcherRequests.userId, id), isNull(researcherRequests.decidedAt)));
    return {
      email: researcher.email,
      name: researcher.name,
      accountUrl: server.login?.accountUrl ?? null,
      role: researcher.accountRole,
      limits: await effectiveLimits(db, id),
      usage: await usage(db, id),
      researcherRequest: request && researcher.accountRole === "user" ? { at: request.at } : null,
      canRequestResearcher: (await getSettings(db)).registration.requests,
      twoFactor: {
        enabled: !server.insecure.disable2fa,
        used: researcher.mfa,
        adminOff: researcher.adminOff ?? false,
      },
      stepUp: { until: freshUntil(server, researcher) },
      linkNeeded: await linkNeeded(id),
    };
  }

  app.get("/me", signedIn, async (c) => c.json(await meResponse(c)));

  // Asking for an account role: the person themselves, in a web session
  app.post("/me/researcher-request", signedIn, webOnly, async (c) => {
    const body = await parseJson(c, ResearcherRequestWriteSchema);
    if (c.get("researcher").accountRole !== "user") throw new HttpError(409, "You are a researcher already");
    if (!(await getSettings(db)).registration.requests)
      throw new HttpError(403, "This server doesn't take requests: ask its admins to invite your email address");
    await db
      .insert(researcherRequests)
      .values({ userId: userId(c), message: body.message })
      .onConflictDoUpdate({
        target: researcherRequests.userId,
        set: { message: sql`excluded.message`, at: sql`now()`, decidedAt: null, decidedBy: null, approved: null },
      });
    return c.json(await meResponse(c));
  });

  app.get("/me/deletion", signedIn, async (c) => c.json(await accountDeletion(db, userId(c))));

  // Deleting one's account: sensitive, and confirmed by typing its email address. Studies
  // only this user has a role in go with it; others' studies keep it (shared/accounts.ts).
  app.delete("/me", signedIn, requireSensitive(server), async (c) => {
    const { confirm } = await parseJson(c, ConfirmDeletionSchema);
    const deleted = await deleteAccount(db, userId(c), confirm);
    for (const study of deleted.studies) await forgetDeletedStudy(server, study.id);
    void server.login?.tokens.revoke(deleted.sessions);
    deleteCookie(c, SESSION_COOKIE, { path: "/" });
    return c.body(null, 204);
  });

  // The user's logins (browsers): only in a web session, as an API key can't
  // see or end them. Ending one's other sessions protects the account, so it
  // needs no step-up; this session ends with Log out (researcher/login.ts).
  // Connections (docs/coder-identity.md §5): personal data, so never with a key, also not through MCP
  app.get("/me/connections", signedIn, webOnly, async (c) => c.json(await connectionsOf(db, userId(c))));
  app.put("/me/connections/:userId/tags", signedIn, webOnly, async (c) => {
    const { tags } = await parseJson(c, ConnectionTagsSchema);
    return c.json({ tags: await setConnectionTags(db, userId(c), idParam(c, "userId"), tags) });
  });

  app.get("/me/sessions", signedIn, webOnly, async (c) => {
    const current = c.get("researcher").sessionId;
    const list = await listUserSessions(db, userId(c), server.loginLimits);
    return c.json(list.map((session) => ({ ...session, current: session.id === current })));
  });

  app.delete("/me/sessions/:id", signedIn, webOnly, async (c) => {
    const id = idParam(c, "id");
    if (id === c.get("researcher").sessionId)
      throw new HttpError(409, "This is the session you are using: log out instead", "current_session");
    const ended = await endUserSession(db, userId(c), id);
    if (!ended) return c.json({ error: "Session not found" }, 404);
    void server.login?.tokens.revoke([ended]);
    await log(c, "session_ended_by_user", { sessionId: id });
    return c.body(null, 204);
  });

  app.post("/me/sessions/end-others", signedIn, webOnly, async (c) => {
    const ended = await endOtherUserSessions(db, userId(c), c.get("researcher").sessionId ?? 0);
    void server.login?.tokens.revoke(ended);
    if (ended.length) await log(c, "session_ended_by_user", { others: ended.length });
    return c.json({ ended: ended.length });
  });

  // The user's recent account activity (their security log): in a web session only, as their sessions
  app.get("/me/activity", signedIn, webOnly, async (c) =>
    c.json(await accountActivity(db, userId(c), parseQuery(c, LogPageQuerySchema))),
  );

  // The user's keys, with their activity (what is still counted in memory first): in a web
  // session only, as their sessions
  app.get("/me/keys", signedIn, webOnly, async (c) => c.json(await listApiKeys(db, userId(c), server.keyUsage)));

  // Sensitive: only in a web session with a recent login (step-up), never with an API key
  app.post("/me/keys", signedIn, requireSensitive(server), async (c) => {
    const body = await parseJson(c, ApiKeyWriteSchema);
    await checkKeyStudies(server, c.get("researcher"), body.studies);
    const expiresAt = body.expiresInDays === null ? null : new Date(Date.now() + body.expiresInDays * 86_400_000);
    const key = await createApiKey(db, userId(c), {
      label: body.label,
      scopes: body.scopes,
      studies: body.studies,
      expiresAt,
    });
    await log(c, "api_key_created", {
      keyId: key.id,
      label: key.label,
      scopes: key.scopes,
      studies: key.studies,
      expiresAt,
    });
    return c.json(key, 201);
  });

  // A key's scopes and studies, by its owner in a web session: giving it more is sensitive,
  // as making a key, and a key made through OAuth only loses them (more needs a new consent)
  app.patch("/me/keys/:id", signedIn, webOnly, async (c) => {
    const edit = await parseJson(c, ApiKeyEditSchema);
    const found = await apiKeyOf(db, userId(c), idParam(c, "id"));
    if (!found) return c.json({ error: "API key not found" }, 404);
    if (!found.active) throw new HttpError(409, "This key was revoked or has expired", "key_inactive");
    const change = editedKey(found.key, edit);
    if (change.widens && found.oauth)
      throw new HttpError(
        403,
        "A key made through OAuth can only lose scopes and studies: connect the application again for more",
        "reconnect_required",
      );
    if (change.widens) await checkSensitive(server, c.get("researcher"));
    await checkKeyStudies(server, c.get("researcher"), edit.studies);
    const key = await updateApiKey(db, found.key.id, change);
    await log(c, "api_key_changed", {
      keyId: key.id,
      label: key.label,
      scopes: key.scopes,
      studies: key.studies,
      before: { scopes: found.key.scopes, studies: found.key.studies },
    });
    return c.json(key);
  });

  app.post("/me/keys/:id/revoke", signedIn, requireSensitive(server), async (c) => {
    const key = await revokeApiKey(db, userId(c), idParam(c, "id"));
    if (!key) return c.json({ error: "API key not found" }, 404);
    await log(c, "api_key_revoked", { keyId: key.id, label: key.label });
    return c.json(key);
  });

  return app;
}
