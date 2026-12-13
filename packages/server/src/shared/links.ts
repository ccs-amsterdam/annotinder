import { randomBytes } from "node:crypto";
import {
  joinSignup,
  linkMaxCoders,
  oneWay,
  type DistributionMode,
  type Join,
  type LinkResponse,
} from "@annotinder/contracts";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { deployments, links as linksTable } from "../db/schema/index.js";

/** A new link secret: 128 random bits in hex (also the recruiter page's). */
export const newLinkSecret = (): string => randomBytes(16).toString("hex");

/** A row of `links`: a link (docs/architecture.md §7). */
export type LinkRow = typeof linksTable.$inferSelect;

/** A link for the researcher; `join`: how coders join the deployed study (the most coders a link takes without sign-in). */
export function toLinkResponse(row: LinkRow, join: Join | null): LinkResponse {
  const maxUses = linkMaxCoders(join);
  return {
    id: row.id,
    studyId: row.studyId,
    label: row.label,
    secret: row.secret,
    uses: row.uses,
    distribution: row.distribution,
    ...(maxUses !== undefined ? { maxUses } : {}),
    created: row.created,
    revokedAt: row.revokedAt,
    retiredAt: row.retiredAt,
  };
}

/**
 * The ways of getting units a deployed study's links give new coders: its
 * one way; in a Mixed study all units, and units that still need coders
 * where it has their numbers (`divide`). A set per coder needs coders the
 * researchers add: no link makes those in a Mixed study. Where only the
 * researchers add coders (sign-in without sign-up), a link makes nobody:
 * one link.
 */
function linkWays(deployed: typeof deployments.$inferSelect): DistributionMode[] {
  const one = oneWay(deployed.distribution);
  const makesCoders = deployed.join?.signIn !== true || joinSignup(deployed.join).open;
  if (one || !makesCoders) return [one ?? "all"];
  return deployed.divide ? ["all", "divided"] : ["all"];
}

/**
 * Gives a deployed study its links (docs/architecture.md §7): one per way
 * of getting units its links give (`linkWays`), made at the first deploy
 * (with `secret`, else a random one) and when a deploy makes it Mixed. A
 * study with one way whose link has another way (it changed before coders
 * were in) gives that link the new way; links of a way that is gone are
 * retired. Without a deployment: nothing.
 */
export async function ensureLinks(db: Db, studyId: number, options: { secret?: string } = {}): Promise<void> {
  const [deployed] = await db.select().from(deployments).where(eq(deployments.studyId, studyId));
  if (!deployed) return;
  const wanted = linkWays(deployed);
  const active = await db
    .select({ id: linksTable.id, distribution: linksTable.distribution })
    .from(linksTable)
    .where(and(eq(linksTable.studyId, studyId), isNull(linksTable.retiredAt)))
    .orderBy(asc(linksTable.id));
  const spare = active.filter((l) => !wanted.includes(l.distribution));
  let secret = options.secret;
  for (const way of wanted.filter((w) => !active.some((l) => l.distribution === w))) {
    const relabel = wanted.length === 1 ? spare.shift() : undefined;
    if (relabel) await db.update(linksTable).set({ distribution: way }).where(eq(linksTable.id, relabel.id));
    else {
      await db
        .insert(linksTable)
        .values({ studyId, label: "Open link", distribution: way, secret: secret ?? newLinkSecret() });
      secret = undefined;
    }
  }
  if (spare.length > 0)
    await db
      .update(linksTable)
      .set({ retiredAt: new Date() })
      .where(
        inArray(
          linksTable.id,
          spare.map((l) => l.id),
        ),
      );
}

/** What the coder API needs to know about a link on every request, by secret. */
export interface LinkInfo {
  studyId: number;
}

/** Known links, by secret, for a minute (read on every coder request). */
const linkCache = new Map<string, { info: LinkInfo; until: number }>();

/** What the coder API needs of a link (`LinkInfo`), by its secret; null for an unknown secret. */
export async function linkInfo(db: Db, secret: string): Promise<LinkInfo | null> {
  let cached = linkCache.get(secret);
  if (!cached || cached.until < Date.now()) {
    const [row] = await db
      .select({ studyId: linksTable.studyId })
      .from(linksTable)
      .where(eq(linksTable.secret, secret));
    if (!row) return null; // not cached: anyone can send any secret
    cached = { info: { studyId: row.studyId }, until: Date.now() + 60_000 };
    if (linkCache.size > 10_000) linkCache.clear();
    linkCache.set(secret, cached);
  }
  return cached.info;
}

/** Forgets cached link info (after a link's settings or secret changed). */
export function forgetLink(secret: string): void {
  linkCache.delete(secret);
}
