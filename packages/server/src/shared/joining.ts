import type { JoinCheck, JoinRequest, Joined, StudyResearcher } from "@annotinder/contracts";
import { and, eq, isNull, sql } from "drizzle-orm";
import { row, rows, type Db } from "../db/index.js";
import { roles, studies, users } from "../db/schema/index.js";
import { roleApplies } from "../db/sql.js";
import type { CoderLogin } from "../runtime/types.js";
import { claimCoder, claimedCoder, publicTitle } from "./claimLinks.js";
import { connectStudy, connectionsOf } from "./connections.js";
import { HttpError } from "./http.js";
import { coderOfUser, lockCoders, signUpCoder, signUpTakes, addressTaken, type StudyCoder } from "./studyCoders.js";

// Joining a team's study on the join screen (docs/coder-identity.md §5):
// before anything else, someone who may join sees the study's researchers
// and that each side will see the other's name and address; joining
// connects them (shared/connections.ts). Nothing is stored before.

/** How a login joins: as the coder the researchers invited, a claim link's coder, by self sign-up, or as a researcher of the study. */
type Way =
  | { kind: "invited"; coder: StudyCoder }
  | { kind: "claim"; coder: StudyCoder }
  | { kind: "joined" }
  | { kind: "sign_up" }
  | { kind: "researcher" };

interface Target {
  studyId: number;
  title: string | null;
  way: Way;
  /** The login has a role in the study. */
  researcher: boolean;
}

/** 403 `coder_left`: the coder left the study. */
export const coderLeft = () => new HttpError(403, "You left this study", "coder_left");

/** 403 `email_not_allowed`: the login isn't one of the team's coders, and can't join. */
export const noAccess = () => new HttpError(403, "This email address has no access to this study", "email_not_allowed");

/** A team's study, deployed and not suspended, by its public id (404 otherwise), with its public title. */
async function teamStudy(db: Db, deployment: string): Promise<{ id: number; title: string | null }> {
  const [found] = await db
    .select({
      id: studies.id,
      title: sql<string | null>`(${publicTitle})`,
      deployed: sql<boolean>`EXISTS (${publicTitle})`,
    })
    .from(studies)
    .where(and(eq(studies.publicId, deployment), eq(studies.kind, "team"), isNull(studies.suspendedAt)));
  if (!found?.deployed) throw new HttpError(404, "This link doesn't work", "link_not_found");
  return found;
}

/** Whether the secret is a link of the study that takes new coders. */
async function linkTakesCoders(db: Db, studyId: number, secret: string | undefined): Promise<boolean> {
  if (!secret) return false;
  const found = await row<{ one: number }>(
    db,
    sql`SELECT 1 AS one FROM links WHERE study_id = ${studyId} AND secret = ${secret}
        AND retired_at IS NULL AND revoked_at IS NULL`,
  );
  return found !== undefined;
}

/** Whether the login has a role of its own in the study that applies (not one for an email domain or everyone). */
async function hasRole(db: Db, studyId: number, userId: number): Promise<boolean> {
  const found = await db
    .select({ one: sql`1` })
    .from(roles)
    .innerJoin(users, eq(users.id, roles.userId))
    .where(
      and(eq(roles.studyId, studyId), eq(roles.userId, userId), isNull(roles.emailDomain), roleApplies(roles, users)),
    )
    .limit(1);
  return found.length > 0;
}

/**
 * How the login may join the study the request names (a claim link's
 * token names its coder): 403 `coder_left` for a coder who left,
 * `email_not_allowed` for someone who can't join.
 */
async function joinTarget(db: Db, request: JoinRequest, login: CoderLogin): Promise<Target> {
  if (request.token) {
    const { coder, title } = await claimedCoder(db, { deployment: request.deployment, token: request.token });
    return { studyId: coder.studyId, title, way: { kind: "claim", coder }, researcher: false };
  }
  const { id: studyId, title } = await teamStudy(db, request.deployment);
  const researcher = await hasRole(db, studyId, login.id);
  return { studyId, title, researcher, way: await wayOf(db, studyId, request, login, researcher) };
}

async function wayOf(db: Db, studyId: number, request: JoinRequest, login: CoderLogin, researcher: boolean) {
  const coder = await coderOfUser(db, studyId, login.id);
  if (coder?.leftAt) throw coderLeft();
  if (coder?.joinedAt) return { kind: "joined" } as const;
  if (coder) return { kind: "invited", coder } as const;
  if (researcher) return { kind: "researcher" } as const;
  if ((await linkTakesCoders(db, studyId, request.link)) && (await signUpTakes(db, studyId, login)))
    return { kind: "sign_up" } as const;
  throw noAccess();
}

/**
 * Whether a login without a coder in the study may join it: a researcher
 * of the study, or one self sign-up takes (on a link that takes coders).
 */
export async function mayJoin(db: Db, studyId: number, login: CoderLogin, link: string | undefined): Promise<boolean> {
  if (await hasRole(db, studyId, login.id)) return true;
  return (await linkTakesCoders(db, studyId, link)) && (await signUpTakes(db, studyId, login));
}

/**
 * The join screen: the study's title, its researchers (its registered
 * users with a role, but the login: name, address, the contact person,
 * studies shared with the login), and the study's id when the login is one
 * of them.
 */
export async function checkJoin(db: Db, request: JoinRequest, login: CoderLogin): Promise<JoinCheck> {
  const target = await joinTarget(db, request, login);
  return {
    title: target.title,
    researchers: await researchersOf(db, target.studyId, login.id),
    researcherOf: target.researcher ? target.studyId : null,
  };
}

/** The study's registered users with a role, but `except`: for the join screen. */
async function researchersOf(db: Db, studyId: number, except: number): Promise<StudyResearcher[]> {
  const found = await rows<{ userId: number; name: string | null; email: string; contact: boolean }>(
    db,
    sql`SELECT DISTINCT u.id AS "userId", u.name, u.email, u.id = s.contact_user_id AS contact
        FROM roles r JOIN users u ON u.id = r.user_id JOIN studies s ON s.id = r.study_id
        WHERE r.study_id = ${studyId} AND r.email_domain IS NULL AND u.registered_at IS NOT NULL AND u.id <> ${except}
        ORDER BY contact DESC, u.email`,
  );
  const shared = new Map((await connectionsOf(db, except)).map((c) => [c.userId, c.studies]));
  return found.map(({ userId, ...r }) => ({ ...r, studies: shared.get(userId) ?? 0 }));
}

/**
 * Joins as `checkJoin` allows, one at a time per study: an invited coder
 * is joined, a claim link's coder claimed, and self sign-up or a
 * researcher makes a new coder; then the study's connections are made.
 * Returns the study's link, to start coding there.
 */
export async function join(db: Db, request: JoinRequest, login: CoderLogin): Promise<Joined> {
  const { studyId } = await joinTarget(db, request, login);
  await lockCoders(db, studyId);
  // Once more under the lock: two joins at once join once
  const { way } = await joinTarget(db, request, login);
  if (way.kind === "invited") await joinInvited(db, way.coder);
  if (way.kind === "claim") await claimCoder(db, way.coder, login);
  if (way.kind === "sign_up" || way.kind === "researcher") {
    if (await addressTaken(db, studyId, login.email))
      throw new HttpError(409, `${login.email} is another coder's address in this study`, "coder_exists");
    await signUpCoder(db, studyId, login);
  }
  await connectStudy(db, studyId);
  const link = await row<{ secret: string }>(
    db,
    sql`SELECT secret FROM links WHERE study_id = ${studyId} AND retired_at IS NULL AND revoked_at IS NULL ORDER BY id LIMIT 1`,
  );
  return { link: link?.secret ?? null };
}

async function joinInvited(db: Db, coder: StudyCoder): Promise<void> {
  await db.execute(
    sql`UPDATE coders SET joined_at = now() WHERE study_id = ${coder.studyId} AND coder = ${coder.coder} AND joined_at IS NULL`,
  );
}
