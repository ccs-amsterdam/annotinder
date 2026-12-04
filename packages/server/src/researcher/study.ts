import { Hono } from "hono";
import { listPage } from "../shared/paging.js";
import { StudyWriteSchema } from "@annotinder/contracts";
import { and, asc, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { apiKeys, roles, studies as studiesTable } from "../db/schema/index.js";
import { studyRole } from "../db/sql.js";
import type { Server, Env } from "../context.js";
import { requireResearcher, type Researcher } from "./auth.js";
import { toStudyResponse } from "../shared/studies.js";
import { effectiveLimits, usage } from "../shared/accounts.js";
import { HttpError } from "../shared/http.js";
import { parseJson } from "../shared/request.js";
import { noteChange } from "../shared/studyChanges.js";

// A server hosts any number of studies. A researcher (account role, see
// docs/accounts.md) may create one within their limits: they own it (it
// counts against their limits) and become its ADMIN. The list shows the studies
// a user has a role in (with development headers: all studies).
export function studies(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  app.get("/study", requireResearcher(server, { scope: "studies:read" }), async (c) => {
    const researcher = c.get("researcher");
    const rows = await db
      .select()
      .from(studiesTable)
      .where(
        and(
          researcher.devRole ? undefined : isNotNull(studyRole(studiesTable.id, researcher.userId)),
          // A key: the studies it may reach, that let keys read them (an MCP key: whose AI policy allows AI)
          researcher.studies ? inArray(studiesTable.id, researcher.studies) : undefined,
          researcher.scopes
            ? researcher.via === "mcp"
              ? ne(studiesTable.aiLevel, "none")
              : sql`'studies:read' = ANY(${studiesTable.keyScopes})`
            : undefined,
        ),
      )
      .orderBy(asc(studiesTable.id));
    return c.json(listPage(c, "studies", rows.map(toStudyResponse)));
  });

  app.post("/study", requireResearcher(server, { role: "researcher", scope: "studies:create" }), async (c) => {
    const body = await parseJson(c, StudyWriteSchema);

    const researcher = c.get("researcher");
    const ownerId = researcher.userId;
    await checkNewStudy(db, researcher);
    const row = await db.transaction(async (tx) => {
      const [study] = await tx
        .insert(studiesTable)
        .values({
          name: body.name,
          archived: body.archived ?? false,
          ownerId,
          ...(body.reopenMinutes !== undefined ? { reopenMinutes: body.reopenMinutes } : {}),
        })
        .returning();
      // Development headers keep the bootstrap rule instead (a study without user roles is open).
      if (!researcher.devRole) await tx.insert(roles).values({ role: "ADMIN", studyId: study!.id, userId: ownerId });
      return study!;
    });
    await addToKeyStudies(db, researcher, row.id);
    noteChange(c, "study_created", {}, row.id);
    return c.json(toStudyResponse(row), 201);
  });

  return app;
}

/** A study a key made: a key limited to studies reaches it from now on. */
export async function addToKeyStudies(db: Db, researcher: Researcher, studyId: number): Promise<void> {
  if (!researcher.keyId || !researcher.studies) return;
  await db
    .update(apiKeys)
    .set({ studyIds: sql`array_append(${apiKeys.studyIds}, ${studyId}::integer)` })
    .where(eq(apiKeys.id, researcher.keyId));
}

/**
 * Refuses a new study past the owner's limit on studies (docs/accounts.md).
 * The routes that create one need `studies:create` from a key; a key limited
 * to studies may create too, and reaches the new one (`addToKeyStudies`).
 */
export async function checkNewStudy(db: Db, researcher: Researcher): Promise<void> {
  const { studies: maxStudies } = await effectiveLimits(db, researcher.userId);
  if (maxStudies != null && (await usage(db, researcher.userId)).studies >= maxStudies) {
    throw new HttpError(
      403,
      `You can own at most ${maxStudies} studies: delete one, or ask an admin for more`,
      "limit_reached",
    );
  }
}
