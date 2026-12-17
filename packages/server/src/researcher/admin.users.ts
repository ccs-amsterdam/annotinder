import { Hono, type Context } from "hono";
import type { Server, Env } from "../context.js";
import { HttpError } from "../shared/http.js";
import { idParam, parseJson, parseQuery } from "../shared/request.js";
import {
  AdminListQuerySchema,
  AdminUserCreateSchema,
  AdminUserUpdateSchema,
  ConfirmDeletionSchema,
  type AccountRole,
  type AdminUser,
  type AdminUserUpdate,
} from "@annotinder/contracts";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { roles, sessions, users } from "../db/schema/index.js";
import {
  accountDeletion,
  deleteAccount,
  holdsAdminRole,
  limitsOf,
  loadLimitRules,
  setServerRole,
  userForEmail,
  type LimitRules,
} from "../shared/accounts.js";
import {
  adminLogger,
  selectUsers,
  usersAfter,
  usersMatching,
  listedUsers,
  usersOrder,
  type UserRow,
} from "../shared/adminQueries.js";
import { pageOfRows } from "../shared/paging.js";
import { forgetDeletedStudy } from "../shared/studies.js";
import { endedSession } from "../shared/sessions.js";
import { checkSensitive } from "./auth.js";

/**
 * Applies an admin's change to a user (`grantedBy`: the admin's email):
 * server role, restored roles, plan, limits, blocking. Returns the
 * sessions that blocking ended (their logins end now; API keys stop
 * working too, shared/accounts.ts).
 */
async function applyUserUpdate(tx: Db, id: number, update: AdminUserUpdate, grantedBy: string) {
  if (update.role) await setServerRole(tx, id, update.role, grantedBy);
  // The safeguards turned their roles off: restored (their dates count from now)
  if (update.restoreRoles)
    await tx
      .update(roles)
      .set({ grantedAt: sql`now()` })
      .where(eq(roles.userId, id));
  const user = eq(users.id, id);
  if (update.planId !== undefined) await tx.update(users).set({ planId: update.planId }).where(user);
  if (update.limits) await tx.update(users).set({ limits: update.limits }).where(user);
  if (update.blocked === true) {
    await tx
      .update(users)
      .set({ blockedAt: sql`COALESCE(${users.blockedAt}, now())` })
      .where(user);
    return tx.delete(sessions).where(eq(sessions.userId, id)).returning(endedSession);
  }
  if (update.blocked === false) await tx.update(users).set({ blockedAt: null }).where(user);
  return [];
}

/** What an admin's change to a user is called in the admin log. */
function updateAction(update: AdminUserUpdate): string {
  if (update.blocked === true) return "block user";
  if (update.blocked === false) return "unblock user";
  return update.restoreRoles ? "restore roles" : "update user";
}

function toAdminUser({ user, ...row }: UserRow, limitRules: LimitRules): AdminUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: row.role,
    roleVia: row.roleVia,
    registered: row.registered,
    invitationExpired: row.invitationExpired,
    rolesDisabled: row.rolesDisabled,
    hasMfa: user.hasMfa,
    emailVerified: user.emailVerified,
    linked: row.linked,
    planId: user.planId,
    limits: user.limits,
    effectiveLimits: limitsOf(user, limitRules),
    blockedAt: user.blockedAt,
    created: user.created,
    lastLogin: user.lastLoginAt,
    studies: row.studies,
  };
}

/** The users list shows this many at once (the most recently active); searching finds the others. */
const USERS_PAGE = 200;

/** Users: inviting, roles, plans and limits, blocking, deleting. */
export function adminUsers(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();
  const log = adminLogger(db);

  /** The current login provider's issuer (whether users linked a login there). */
  const issuer = () => server.login?.oidc.issuer ?? "";
  /**
   * Checks a change of who is a server admin, which is sensitive
   * (`checkSensitive`, researcher/auth.ts): giving or taking the admin role
   * (`role`: the role the user gets), and anything else done to someone who
   * holds it (blocking, unblocking, restoring their roles, withdrawing their
   * invitation). `within`: the transaction the change is made in.
   */
  async function checkAdminChange(
    c: Context<Env>,
    userId: number,
    change: { role?: AccountRole } = {},
    within: Db = db,
  ) {
    const isAdmin = await holdsAdminRole(within, userId);
    const becomesAdmin = change.role === undefined ? isAdmin : change.role === "admin";
    const changesRole = change.role !== undefined && isAdmin !== becomesAdmin;
    const touchesAdmin = change.role === undefined && isAdmin;
    if (changesRole || touchesAdmin) await checkSensitive(server, c.get("researcher"), within);
  }

  app.get("/admin/users", async (c) => {
    const { q = "", after, limit = USERS_PAGE } = parseQuery(c, AdminListQuerySchema);
    if (after !== undefined && !(await userExists(after)))
      throw new HttpError(400, `after: no user ${after} (start again without after)`);
    const rows = await selectUsers(db, issuer())
      .where(and(listedUsers(db), usersMatching(q), usersAfter(db, after)))
      .orderBy(...usersOrder)
      .limit(limit + 1);
    const page = pageOfRows(
      "users",
      rows.map((row) => ({ id: row.user.id, row })),
      limit,
    );
    // Plans, domain rules and the default plan are read once for the whole page
    const limitRules = await loadLimitRules(db);
    return c.json({ ...page, users: page.users.map(({ row }) => toAdminUser(row, limitRules)) });
  });

  async function userExists(id: number) {
    const [row] = await db.select({ id: users.id }).from(users).where(eq(users.id, id));
    return row !== undefined;
  }

  const adminUser = async (id: number) => {
    const [row] = await selectUsers(db, issuer()).where(eq(users.id, id));
    if (!row) throw new HttpError(404, "User not found");
    return toAdminUser(row, await loadLimitRules(db));
  };

  app.post("/admin/users", async (c) => {
    const user = await parseJson(c, AdminUserCreateSchema);
    const email = user.email.trim().toLowerCase();
    // A user with this email, else an invitation: a shadow user, claimed at their first login
    const id = await db.transaction(async (tx) => {
      const { id } = await userForEmail(tx, email);
      await checkAdminChange(c, id, { role: user.role }, tx);
      await setServerRole(tx, id, user.role, c.get("researcher").email);
      if (user.planId != null) await tx.update(users).set({ planId: user.planId }).where(eq(users.id, id));
      return id;
    });
    await log(c, "add user", email, { role: user.role, planId: user.planId ?? null });
    return c.json(await adminUser(id), 201);
  });

  app.get("/admin/users/:id/deletion", async (c) => {
    const deletion = await accountDeletion(db, idParam(c, "id"));
    if (!deletion) throw new HttpError(404, "User not found");
    return c.json(deletion);
  });

  // An invitation (a shadow user, with its roles) is withdrawn. A registered user's account is
  // deleted as they would delete it themselves (researcher/me.ts): sensitive, confirmed by
  // typing their email address, with the studies only they have a role in.
  app.delete("/admin/users/:id", async (c) => {
    const id = idParam(c, "id");
    const user = await adminUser(id);
    if (!user.registered) {
      await checkAdminChange(c, id);
      await db.delete(users).where(and(eq(users.id, id), isNull(users.registeredAt)));
      await log(c, "withdraw invitation", user.email);
      return c.body(null, 204);
    }
    if (id === c.get("researcher").userId)
      throw new HttpError(409, "This is your own account: delete it on your account page");
    await checkSensitive(server, c.get("researcher"));
    const { confirm } = await parseJson(c, ConfirmDeletionSchema);
    const deleted = await deleteAccount(db, id, confirm);
    for (const study of deleted.studies) await forgetDeletedStudy(server, study.id);
    void server.login?.tokens.revoke(deleted.sessions);
    await log(c, "delete user", deleted.email, {
      studies: deleted.studies.map((study) => `#${study.id} ${study.name}`),
    });
    return c.body(null, 204);
  });

  app.put("/admin/users/:id", async (c) => {
    const id = idParam(c, "id");
    const update = await parseJson(c, AdminUserUpdateSchema);
    const before = await adminUser(id);
    if (id === c.get("researcher").userId && (update.blocked || (update.role && update.role !== "admin"))) {
      throw new HttpError(409, "You can't block yourself or take away your own admin role");
    }
    if (update.role) await checkAdminChange(c, id, { role: update.role });
    if (update.blocked !== undefined || update.restoreRoles) await checkAdminChange(c, id);
    const ended = await db.transaction((tx) => applyUserUpdate(tx, id, update, c.get("researcher").email));
    void server.login?.tokens.revoke(ended);
    await log(c, updateAction(update), before.email, update);
    return c.json(await adminUser(id));
  });

  return app;
}
