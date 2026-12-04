import { Hono } from "hono";
import { and, desc } from "drizzle-orm";
import { AdminListQuerySchema } from "@annotinder/contracts";
import type { Server, Env } from "../context.js";
import { adminLog } from "../db/schema/index.js";
import { logMatching } from "../shared/adminQueries.js";
import { pageOfRows, olderThan } from "../shared/paging.js";
import { parseQuery } from "../shared/request.js";

/** The log shows this many entries at once; searching or paging on finds the others. */
const LOG_PAGE = 100;

/** What admins did, the latest first. */
export function adminLogRoutes(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  app.get("/admin/log", async (c) => {
    const { q = "", after, limit = LOG_PAGE } = parseQuery(c, AdminListQuerySchema);
    const rows = await db
      .select({
        id: adminLog.id,
        at: adminLog.at,
        admin: adminLog.admin,
        action: adminLog.action,
        target: adminLog.target,
        details: adminLog.details,
      })
      .from(adminLog)
      .where(and(logMatching(q), olderThan(adminLog.id, after)))
      .orderBy(desc(adminLog.id))
      .limit(limit + 1);
    return c.json(pageOfRows("entries", rows, limit));
  });

  return app;
}
