import { Hono } from "hono";
import type { Server, Env } from "../context.js";
import { HttpError } from "../shared/http.js";
import { idParam, parseJson, parseQuery } from "../shared/request.js";
import { AdminListQuerySchema, AdminStudyUpdateSchema } from "@annotinder/contracts";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { studies, users } from "../db/schema/index.js";
import { accountRole } from "../db/sql.js";
import { adminLogger, selectStudies, studiesMatching } from "../shared/adminQueries.js";
import { pageOfRows, olderThan } from "../shared/paging.js";

/** The studies list shows this many at once (the newest); searching finds the others. */
const STUDIES_PAGE = 200;

/** Every study on the server, with its owner and size: a new owner, suspending. Never its data. */
export function adminStudies(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();
  const log = adminLogger(db);

  app.get("/admin/studies", async (c) => {
    const { q = "", after, limit = STUDIES_PAGE } = parseQuery(c, AdminListQuerySchema);
    const rows = await selectStudies(db)
      .where(and(studiesMatching(q), olderThan(studies.id, after)))
      .orderBy(desc(studies.id))
      .limit(limit + 1);
    return c.json(pageOfRows("studies", rows, limit));
  });

  app.put("/admin/studies/:id", async (c) => {
    const id = idParam(c, "id");
    const update = await parseJson(c, AdminStudyUpdateSchema);
    const [study] = await db.select({ name: studies.name }).from(studies).where(eq(studies.id, id));
    if (!study) throw new HttpError(404, "Study not found");
    if (update.owner !== undefined) {
      const [owner] = await db
        .select({ id: users.id, role: accountRole(users.id) })
        .from(users)
        .where(and(eq(users.email, update.owner.toLowerCase()), isNotNull(users.registeredAt)))
        .orderBy(sql`${users.lastLoginAt} DESC NULLS LAST`)
        .limit(1);
      if (!owner || owner.role === "user")
        throw new HttpError(400, "The new owner must be a researcher on this server");
      await db.update(studies).set({ ownerId: owner.id }).where(eq(studies.id, id));
    }
    if (update.suspended !== undefined) {
      await db
        .update(studies)
        .set({ suspendedAt: update.suspended ? sql`COALESCE(${studies.suspendedAt}, now())` : null })
        .where(eq(studies.id, id));
      // Coders are refused from now on (the runtime loads again, runtime/store.ts).
      server.deployments.drop(id);
    }
    await log(
      c,
      update.suspended === true ? "suspend study" : update.suspended === false ? "resume study" : "update study",
      `#${id} ${study.name}`,
      update,
    );
    // Its pages, open elsewhere, show the new owner or the suspension
    server.studyEvents.publish(id, ["study"], "web");
    const [updated] = await selectStudies(db).where(eq(studies.id, id));
    return c.json(updated!);
  });

  return app;
}
