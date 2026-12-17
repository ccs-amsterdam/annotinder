import { CLAIM_LINK_DAYS, nameOfLogin, signsIn, type ClaimLink, type JoinRequest } from "@annotinder/contracts";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { coderSessions, coders, sessionDevices, studies, users } from "../db/schema/index.js";
import type { CoderLogin } from "../runtime/types.js";
import { dropUnusedShadowUsers } from "./accounts.js";
import { randomToken, sha256Hex } from "./crypto.js";
import { HttpError } from "./http.js";
import { coderOfUser, findCoder, lockCoders, signsInWhere, type StudyCoder } from "./studyCoders.js";

// Claim links (docs/coder-identity.md §5): the researchers give a team's
// coder who isn't linked to an account a link; whoever signs in through it
// becomes that coder, on the join screen (shared/joining.ts). Its token is random and stored as a hash, one per
// coder (a new one replaces it); it works once, for `CLAIM_LINK_DAYS`, and
// not once the coder is linked to an account. A coder's personal link from
// 0.10 is their claim link after the update (migration 0015). A device that
// has the session of a team's coder without an address or login claims
// them the same way (`deviceClaimedCoder`).

/** Whether a coder is linked to an account (a registered user): then they sign in with it, and need no claim link. */
async function hasAccount(db: Db, coder: StudyCoder): Promise<boolean> {
  if (coder.userId === null) return false;
  return (await db.$count(users, and(eq(users.id, coder.userId), sql`${users.registeredAt} IS NOT NULL`))) > 0;
}

/**
 * A new claim link for a team's coder (404 for an unknown coder, 400 for a
 * crowd's, 409 for one linked to an account): its token, shown this once.
 */
export async function makeClaimLink(db: Db, studyId: number, coder: string): Promise<ClaimLink> {
  await lockCoders(db, studyId);
  const found = await findCoder(db, studyId, coder);
  if (!found) throw new HttpError(404, `No coder '${coder}' in this study`);
  if (!signsIn(found.joinedBy)) throw new HttpError(400, "Only a team's coders sign in: a crowd's have no claim link");
  if (await hasAccount(db, found))
    throw new HttpError(409, "This coder is linked to an account already: they sign in with it");
  const token = randomToken();
  const [made] = await db
    .update(coders)
    .set({ claimKeyHash: sha256Hex(token), claimExpiresAt: sql`now() + make_interval(days => ${CLAIM_LINK_DAYS})` })
    .where(and(eq(coders.studyId, studyId), eq(coders.coder, coder)))
    .returning({ expiresAt: coders.claimExpiresAt });
  return { token, expiresAt: made!.expiresAt! };
}

/** 404 `claim_invalid`: the link is unknown, used, replaced or expired, or its coder is linked to an account. */
export const claimInvalid = () =>
  new HttpError(404, "This claim link doesn't work (any more): ask the researchers for a new one", "claim_invalid");

/** The coder a claim link names while it works (404 `claim_invalid` otherwise), with its study's public title. */
export async function claimedCoder(db: Db, { deployment, token }: { deployment: string; token: string }) {
  const [found] = await db
    .select({ coder: coders, title: sql<string | null>`(${publicTitle})` })
    .from(coders)
    .innerJoin(studies, eq(studies.id, coders.studyId))
    .where(
      and(
        eq(coders.claimKeyHash, sha256Hex(token)),
        gt(coders.claimExpiresAt, sql`now()`),
        eq(studies.publicId, deployment),
        eq(studies.kind, "team"),
        isNull(studies.suspendedAt),
      ),
    );
  if (!found || (await hasAccount(db, found.coder))) throw claimInvalid();
  return found;
}

/** The study of the coder a claim link names while it works; null otherwise. */
export async function claimLinkStudy(db: Db, token: string): Promise<number | null> {
  const [found] = await db
    .select()
    .from(coders)
    .where(and(eq(coders.claimKeyHash, sha256Hex(token)), gt(coders.claimExpiresAt, sql`now()`)));
  return found && !(await hasAccount(db, found)) ? found.studyId : null;
}

/**
 * Whether a device whose session is of this coder claims them: a team's
 * coder without an address, linked to no login. Such a coder can't code
 * until they are linked to a login.
 */
export const claimsByDevice = (coder: Pick<StudyCoder, "joinedBy" | "email" | "userId">): boolean =>
  signsIn(coder.joinedBy) && coder.email === null && coder.userId === null;

/**
 * The coder whose session the device has (by its key) while the device
 * claims them (`claimsByDevice`; 404 `claim_invalid` otherwise), with the
 * study's public title. The key is the device's own: its id is random and
 * never leaves the device's cookie.
 */
export async function deviceClaimedCoder(db: Db, { deployment, deviceKey }: { deployment: string; deviceKey: string }) {
  const [found] = await db
    .select({ coder: coders, title: sql<string | null>`(${publicTitle})` })
    .from(sessionDevices)
    .innerJoin(coderSessions, eq(coderSessions.id, sessionDevices.sessionId))
    .innerJoin(coders, and(eq(coders.studyId, coderSessions.studyId), eq(coders.coder, coderSessions.coder)))
    .innerJoin(studies, eq(studies.id, coders.studyId))
    .where(
      and(
        eq(sessionDevices.keyHash, deviceKey),
        eq(studies.publicId, deployment),
        eq(studies.kind, "team"),
        isNull(studies.suspendedAt),
        signsInWhere,
        isNull(coders.email),
        isNull(coders.userId),
      ),
    );
  if (!found) throw claimInvalid();
  return found;
}

/** What names who joins: a claim link's token, or the device's key (`deviceKey`: only the server sets it). */
export type JoinAsked = JoinRequest & { deviceKey?: string };

/** The coder a join claims, with the study's public title: by the device's key or the claim link's token; null for neither. */
export function claimOf(db: Db, request: JoinAsked) {
  const { deployment, deviceKey, token } = request;
  if (deviceKey) return deviceClaimedCoder(db, { deployment, deviceKey });
  return token ? claimedCoder(db, { deployment, token }) : null;
}

/** The deployed design's public title (never the study's name: that is private). */
export const publicTitle = sql`SELECT dv.public->>'title' FROM deployments d JOIN design_versions dv ON dv.id = d.design_version_id
  WHERE d.study_id = ${studies.id}`;

/**
 * The login becomes the claim link's coder, who joins (a coder who had
 * started has joined since): linked to it, with
 * its (verified) address, confirmed, and its name if the coder has none.
 * The link stops working. 409 `coder_exists` when the login is a coder of
 * the study already, or its address is another coder's. Under `lockCoders`.
 */
export async function claimCoder(db: Db, claimed: StudyCoder, login: CoderLogin): Promise<void> {
  const { studyId } = claimed;
  if (await coderOfUser(db, studyId, login.id))
    throw new HttpError(409, "You're a coder of this study already", "coder_exists");
  const email = login.email.toLowerCase();
  const taken = and(
    eq(coders.studyId, studyId),
    sql`lower(${coders.email}) = ${email}`,
    sql`${coders.coder} <> ${claimed.coder}`,
  );
  if ((await db.$count(coders, taken)) > 0)
    throw new HttpError(409, `${email} is another coder's address in this study: ask the researchers`, "coder_exists");
  const name = nameOfLogin(login.name);
  await db
    .update(coders)
    .set({
      userId: login.id,
      email,
      emailVerifiedAt: sql`now()`,
      joinedAt: sql`coalesce(${coders.joinedAt}, now())`,
      ...(name ? { name: sql`coalesce(${coders.name}, ${name})` } : {}),
      claimKeyHash: null,
      claimExpiresAt: null,
    })
    .where(and(eq(coders.studyId, studyId), eq(coders.coder, claimed.coder)));
  await dropUnusedShadowUsers(db, [claimed.userId]);
}
