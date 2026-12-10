import { randomBytes } from "node:crypto";
import { pageOfRows } from "../shared/paging.js";
import { Hono } from "hono";
import { DEFAULT_LIST_LIMIT, ListQuerySchema } from "@annotinder/contracts";
import { and, asc, eq, sql, type SQL } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { links as linksTable } from "../db/schema/index.js";
import type { Server, Env } from "../context.js";
import { requireStudyUser } from "./auth.js";
import { forgetLink, toLinkResponse, type LinkRow } from "../shared/links.js";
import { deployedInvite } from "../shared/coderKind.js";
import { idParam, parseQuery } from "../shared/request.js";

// A study's link (docs/architecture.md §7): made at its first deploy
// (shared/links.ts `ensureLink`), with the design's settings; here only
// revoking and reopening, and a new secret.

/** A study's link, by id (from the path). */
const linkWhere = (studyId: number, id: number) => and(eq(linksTable.studyId, studyId), eq(linksTable.id, id));

/** Whether a link is retired: the list shows those last. */
const retired = sql<boolean>`${linksTable.retiredAt} IS NOT NULL`;

/** The links after link `after` in the list's order (active ones first, then by id). */
function linksAfter(db: Db, after: number | undefined): SQL | undefined {
  if (after === undefined) return undefined;
  const cursor = db.select({ retired, id: linksTable.id }).from(linksTable).where(eq(linksTable.id, after));
  return sql`(${retired}, ${linksTable.id}) > (${cursor})`;
}

export function links(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();
  const respond = async (row: LinkRow) => Response.json(toLinkResponse(row, await deployedInvite(db, row.studyId)));

  app.get("/study/:studyId/links", requireStudyUser(server, "WRITE", "results:read"), async (c) => {
    const { after, limit = DEFAULT_LIST_LIMIT } = parseQuery(c, ListQuerySchema);
    const rows = await db
      .select()
      .from(linksTable)
      .where(and(eq(linksTable.studyId, c.get("studyId")), linksAfter(db, after)))
      .orderBy(retired, asc(linksTable.id))
      .limit(limit + 1);
    const invite = await deployedInvite(db, c.get("studyId"));
    return c.json(
      pageOfRows(
        "links",
        rows.map((row) => toLinkResponse(row, invite)),
        limit,
      ),
    );
  });

  // No new coders from this link; coders who already started keep working.
  app.post(
    "/study/:studyId/links/:id/revoke",
    requireStudyUser(server, "WRITE", ["studies:write", "results:read"]),
    async (c) => {
      const [row] = await db
        .update(linksTable)
        .set({ revokedAt: sql`COALESCE(${linksTable.revokedAt}, now())` })
        .where(linkWhere(c.get("studyId"), idParam(c, "id")))
        .returning();
      if (!row) return c.json({ error: "Link not found" }, 404);
      return respond(row);
    },
  );

  // Open to new coders again (undoes a revoke)
  app.post(
    "/study/:studyId/links/:id/reopen",
    requireStudyUser(server, "WRITE", ["studies:write", "results:read"]),
    async (c) => {
      const [row] = await db
        .update(linksTable)
        .set({ revokedAt: null })
        .where(linkWhere(c.get("studyId"), idParam(c, "id")))
        .returning();
      if (!row) return c.json({ error: "Link not found" }, 404);
      return respond(row);
    },
  );

  // A new secret: the old link stops working (e.g. it was shared too widely); sessions that started go on.
  app.post(
    "/study/:studyId/links/:id/secret",
    requireStudyUser(server, "WRITE", ["studies:write", "results:read"]),
    async (c) => {
      const [old] = await db
        .select()
        .from(linksTable)
        .where(linkWhere(c.get("studyId"), idParam(c, "id")));
      if (!old) return c.json({ error: "Link not found" }, 404);
      const [row] = await db
        .update(linksTable)
        .set({ secret: randomBytes(16).toString("hex") })
        .where(eq(linksTable.id, old.id))
        .returning();
      forgetLink(old.secret);
      return respond(row!);
    },
  );

  return app;
}
