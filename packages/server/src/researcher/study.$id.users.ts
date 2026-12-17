import { Hono } from "hono";
import { StudyUsersWriteSchema, type Role, type StudyUserResponse } from "@annotinder/contracts";
import type { Server, Env } from "../context.js";
import { checkStudySensitive, requireStudyUser, webOnly } from "./auth.js";
import { and, asc, eq, inArray, isNotNull, isNull, notInArray, sql } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { roles, studies, users } from "../db/schema/index.js";
import { roleApplies } from "../db/sql.js";
import { roleTarget, userForEmail } from "../shared/accounts.js";
import { connectStudy } from "../shared/connections.js";
import { HttpError } from "../shared/http.js";
import { firstDuplicate } from "../shared/lists.js";
import { parseJson } from "../shared/request.js";
import { securityLog } from "../shared/securityLog.js";
import { recordedAddress } from "../shared/clientAddress.js";
import { noteChange, noteNoChange } from "../shared/studyChanges.js";

// A study's users: roles in the study given to users (docs/accounts.md). An
// email address without a user becomes an invitation (a shadow user), which
// its owner's first login claims. Changing them is for web sessions only
// (`webOnly`: never an API key, also not through MCP), and giving or taking
// the ADMIN role is sensitive (researcher/auth.ts). A role the safeguards turned off is
// turned on again only when asked (`restore`).

const THREE_MONTHS_MS = 91 * 24 * 60 * 60_000;

/** A role the safeguards turned off: a registered user's that doesn't apply, or an invitation unclaimed for 3 months. */
const isDisabled = (r: { registered: boolean; applies: boolean; grantedAt: Date }) =>
  r.registered ? !r.applies : Date.now() > r.grantedAt.getTime() + THREE_MONTHS_MS;

/** A study's roles given to users (not to email domains). */
const userRolesOf = (studyId: number) =>
  and(eq(roles.studyId, studyId), isNotNull(roles.userId), isNull(roles.emailDomain));

/** The users with a role in the study, and whether it applies (the safeguards). */
const rolesOf = (db: Db, studyId: number) =>
  db
    .select({
      userId: users.id,
      email: users.email,
      name: users.name,
      role: sql<Role>`${roles.role}`,
      grantedAt: roles.grantedAt,
      registered: sql<boolean>`${users.registeredAt} IS NOT NULL`,
      applies: roleApplies(roles, users),
    })
    .from(roles)
    .innerJoin(users, eq(users.id, roles.userId))
    .where(userRolesOf(studyId))
    .orderBy(asc(users.email));

/** A new list of a study's users, against the roles it has now. */
interface TeamPlan {
  /** The role each user on the list gets, by user id. */
  wanted: Map<number, Role>;
  /** The email address of each user who has or gets a role. */
  emailOf: Map<number, string>;
  /** Each user whose role changes (null: none). */
  changes: { email: string; from: Role | null; to: Role | null }[];
  /** The users whose role the safeguards turned off and that applies again (its date counts from now). */
  restored: number[];
}

/** What a new list of users changes in the study's team; a user (an invitation) for each new email address. */
async function planTeam(
  tx: Db,
  studyId: number,
  list: { email: string; role: Role; restore?: boolean }[],
): Promise<TeamPlan> {
  const before = await rolesOf(tx, studyId);
  const wanted = new Map<number, Role>();
  const emailOf = new Map(before.map((r) => [r.userId, r.email]));
  const restore = new Set<number>();
  for (const user of list) {
    const { id } = await userForEmail(tx, user.email);
    wanted.set(id, user.role);
    emailOf.set(id, user.email);
    if (user.restore) restore.add(id);
  }
  const roleBefore = new Map(before.map((r) => [r.userId, r.role]));
  const changes = [...emailOf]
    .map(([id, email]) => ({ email, from: roleBefore.get(id) ?? null, to: wanted.get(id) ?? null }))
    .filter((change) => change.from !== change.to);
  const restored = before.filter((r) => restore.has(r.userId) && isDisabled(r)).map((r) => r.userId);
  return { wanted, emailOf, changes, restored };
}

/**
 * Saves a study's team: removes the roles of users not on the list, gives or
 * changes the others' (a role given again or changed counts from now; an
 * unchanged one keeps its date), and restores the `restored` ones.
 */
async function saveTeam(tx: Db, studyId: number, { wanted, restored }: TeamPlan, grantedBy: string): Promise<void> {
  await tx.delete(roles).where(and(userRolesOf(studyId), notInArray(roles.userId, [...wanted.keys()])));
  for (const [userId, role] of wanted) {
    await tx
      .insert(roles)
      .values({ role, studyId, userId, grantedBy })
      .onConflictDoUpdate({
        target: roleTarget,
        set: {
          role: sql`excluded.role`,
          grantedBy: sql`excluded.granted_by`,
          grantedAt: sql`CASE WHEN ${roles.role} = excluded.role THEN ${roles.grantedAt} ELSE now() END`,
        },
      });
  }
  if (restored.length > 0) {
    await tx
      .update(roles)
      .set({ grantedAt: sql`now()` })
      .where(and(userRolesOf(studyId), inArray(roles.userId, restored)));
  }
}

/**
 * The contact person keeps a role (docs/coder-identity.md §2): a list
 * without them is refused (400 `contact_without_role`) until another
 * contact person is chosen in Settings.
 */
async function keepContact(tx: Db, studyId: number, { wanted, emailOf }: TeamPlan): Promise<void> {
  const [study] = await tx.select({ contact: studies.contactUserId }).from(studies).where(eq(studies.id, studyId));
  const contact = study?.contact;
  if (contact == null || wanted.has(contact)) return;
  const who = emailOf.get(contact) ?? "The contact person";
  throw new HttpError(
    400,
    `${who} is the study's contact person: choose another one in Settings first`,
    "contact_without_role",
  );
}

export function studyUsers(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  app.get("/study/:studyId/users", requireStudyUser(server, "ADMIN"), async (c) => {
    const rows = await rolesOf(db, c.get("studyId"));
    return c.json(
      rows.map((r): StudyUserResponse => ({
        userId: r.userId,
        email: r.email,
        name: r.name,
        role: r.role,
        pending: !r.registered,
        disabled: isDisabled(r),
      })),
    );
  });

  app.put("/study/:studyId/users", requireStudyUser(server, "ADMIN"), webOnly, async (c) => {
    const body = await parseJson(c, StudyUsersWriteSchema);
    // The list replaces the study's users: it must keep someone who can manage them.
    if (!body.users.some((u) => u.role === "ADMIN")) return c.json({ error: "A study needs at least one ADMIN" }, 400);

    const users = body.users.map((u) => ({ ...u, email: u.email.trim().toLowerCase() }));
    const emails = users.map((u) => u.email);
    const twice = firstDuplicate(emails);
    if (twice) return c.json({ error: `${twice} is in the list twice` }, 400);

    const studyId = c.get("studyId");
    const researcher = c.get("researcher");
    const address = recordedAddress(c, server.trustProxy);
    await db.transaction(async (tx) => {
      const plan = await planTeam(tx, studyId, users);
      await keepContact(tx, studyId, plan);
      const { changes, restored, emailOf } = plan;
      const changed = changes.length + restored.length > 0;
      // Every change of the study's team is sensitive: not with an API key, and what the study asks
      if (changed) await checkStudySensitive(server, researcher, studyId, tx);
      await saveTeam(tx, studyId, plan, researcher.email);
      await connectStudy(tx, studyId);
      if (changed)
        await securityLog(
          tx,
          researcher.userId,
          "study_users_changed",
          {
            studyId,
            changes,
            ...(restored.length > 0 ? { restored: restored.map((id) => emailOf.get(id)) } : {}),
          },
          address,
        );
      // The history counts who changed, never names them
      if (changed) noteChange(c, "team_changed", { changed: changes.length, restored: restored.length });
      else noteNoChange(c);
    });
    return c.body(null, 204);
  });

  return app;
}
