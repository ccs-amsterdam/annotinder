import { randomBytes } from "node:crypto";
import {
  DesignItemsSchema,
  linkMaxCoders,
  sessionItem,
  type DesignItem,
  type LinkResponse,
  type SessionItem,
} from "@annotinder/contracts";
import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { links as linksTable } from "../db/schema/index.js";
import { deployedDesignItems } from "./designVersions.js";

/** A row of `links`: a link (docs/architecture.md §7). */
export type LinkRow = typeof linksTable.$inferSelect;

/** A link for the researcher; `session`: the deployed design's Study entry (the most sessions a link starts). */
export function toLinkResponse(row: LinkRow, session: SessionItem | null): LinkResponse {
  const maxUses = linkMaxCoders(session);
  return {
    id: row.id,
    studyId: row.studyId,
    label: row.label,
    secret: row.secret,
    uses: row.uses,
    ...(maxUses !== undefined ? { maxUses } : {}),
    created: row.created,
    revokedAt: row.revokedAt,
    retiredAt: row.retiredAt,
  };
}

/** The deployed design's items, if deployed (and valid, as a deployed design is). */
async function deployedItems(db: Db, studyId: number): Promise<DesignItem[] | null> {
  const items = await deployedDesignItems(db, studyId);
  const parsed = items ? DesignItemsSchema.safeParse(items) : null;
  return parsed?.success ? parsed.data : null;
}

/** The deployed design's Study entry, if deployed. */
export async function deployedSession(db: Db, studyId: number): Promise<SessionItem | null> {
  const items = await deployedItems(db, studyId);
  return items ? sessionItem(items) : null;
}

/**
 * Gives a deployed study its link (docs/architecture.md §7): one per study,
 * made at the first deploy (with `secret`, else a random one). A study
 * whose links are all retired gets a new one. Without a deployment:
 * nothing.
 */
export async function ensureLink(db: Db, studyId: number, options: { secret?: string } = {}): Promise<void> {
  if (!(await deployedDesignItems(db, studyId))) return;
  const [active] = await db
    .select({ id: linksTable.id })
    .from(linksTable)
    .where(and(eq(linksTable.studyId, studyId), isNull(linksTable.retiredAt)))
    .limit(1);
  if (active) return;
  await db
    .insert(linksTable)
    .values({ studyId, label: "Open link", secret: options.secret ?? randomBytes(16).toString("hex") });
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

/** A link as starting from it checks it (not cached: it changes when the researchers revoke it); null for an unknown secret. */
export async function linkState(
  db: Db,
  secret: string,
): Promise<{ studyId: number; revokedAt: Date | null; retiredAt: Date | null } | null> {
  const [link] = await db
    .select({ studyId: linksTable.studyId, revokedAt: linksTable.revokedAt, retiredAt: linksTable.retiredAt })
    .from(linksTable)
    .where(eq(linksTable.secret, secret));
  return link ?? null;
}

/** Forgets cached link info (after a link's settings or secret changed). */
export function forgetLink(secret: string): void {
  linkCache.delete(secret);
}
