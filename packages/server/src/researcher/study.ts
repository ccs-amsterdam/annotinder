import { Hono } from "hono";
import { olderThan, pageOfRows } from "../shared/paging.js";
import {
  DEFAULT_LIST_LIMIT,
  distributionProblem,
  SearchListQuerySchema,
  StudyCreateSchema,
  type StudyCreate,
} from "@annotinder/contracts";
import { and, desc, eq, inArray, isNotNull, ne, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { apiKeys, roles, studies as studiesTable } from "../db/schema/index.js";
import { studyRole } from "../db/sql.js";
import type { Server, Env } from "../context.js";
import { checkScope, requireResearcher, type Researcher } from "./auth.js";
import { toStudyResponse } from "../shared/studies.js";
import { effectiveLimits, usage } from "../shared/accounts.js";
import { HttpError } from "../shared/http.js";
import { parseJson, parseQuery } from "../shared/request.js";
import { holds, idIn } from "../shared/search.js";
import { noteChange } from "../shared/studyChanges.js";

// A server hosts any number of studies. A researcher (account role, see
// docs/accounts.md) may create one within their limits, with who its coders
// are (a team or a crowd), how they get units and what its sensitive actions
// need: they own it (it counts against their limits) and become its ADMIN.
// The list shows the studies a user has a role in (with development headers:
// all studies), newest first.
export function studies(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  app.get("/study", requireResearcher(server, { scope: "studies:read" }), async (c) => {
    const { q = "", after, limit = DEFAULT_LIST_LIMIT } = parseQuery(c, SearchListQuerySchema);
    const rows = await db
      .select()
      .from(studiesTable)
      .where(and(reachable(c.get("researcher")), studiesMatching(q), olderThan(studiesTable.id, after)))
      .orderBy(desc(studiesTable.id))
      .limit(limit + 1);
    const found = rows.map(toStudyResponse);
    return c.json(pageOfRows("studies", found, limit));
  });

  app.post("/study", requireResearcher(server, { role: "researcher", scope: "studies:create" }), async (c) => {
    const body = await parseJson(c, StudyCreateSchema);
    checkKindSettings(body);
    const researcher = c.get("researcher");
    // A crowd's participant id: as when changing it, for an API key
    if (body.participantParam || body.selfSignUp) checkScope(researcher, "studies:deploy");
    const ownerId = researcher.userId;
    await checkNewStudy(db, researcher);
    const row = await db.transaction(async (tx) => {
      const [study] = await tx
        .insert(studiesTable)
        .values({
          name: body.name,
          kind: body.kind,
          archived: body.archived ?? false,
          ownerId,
          ...(body.reopenMinutes !== undefined ? { reopenMinutes: body.reopenMinutes } : {}),
          ...(body.finishMinutes !== undefined ? { finishMinutes: body.finishMinutes } : {}),
          ...(body.finishBy !== undefined ? { finishBy: body.finishBy } : {}),
          ...(body.maxCoders !== undefined ? { maxCoders: body.maxCoders } : {}),
          ...(body.participantParam ? { participantParam: body.participantParam } : {}),
          ...(body.selfSignUp ? { selfSignUp: body.selfSignUp } : {}),
          ...(body.distribution ? { distribution: body.distribution } : {}),
          ...(body.security ?? {}),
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

/** Refuses a new study's settings that don't fit its kind: a distribution of another kind's, a team's participant id (400). */
function checkKindSettings(body: StudyCreate): void {
  const problem = body.distribution && distributionProblem(body.distribution, body.kind);
  if (problem) throw new HttpError(400, problem);
  if (body.kind === "team" && body.participantParam) throw teamParticipantId();
  if (body.kind === "crowd" && body.selfSignUp) throw crowdSelfSignUp();
}

/** 400 for a participant id in a team's study: a team signs in, its link carries none. */
export const teamParticipantId = () =>
  new HttpError(400, "A team's coders sign in: the link carries no participant id");

/** 400 for self sign-up in a crowd's study: everyone with the link takes part already. */
export const crowdSelfSignUp = () =>
  new HttpError(400, "Self sign-up is for a team: a crowd's coders take part by the link without signing in");

/** The studies the researcher reaches: those they have a role in; through a key, those the key may read. */
function reachable(researcher: Researcher): SQL | undefined {
  return and(
    researcher.devRole ? undefined : isNotNull(studyRole(studiesTable.id, researcher.userId)),
    // A key: the studies it may reach, that let keys read them (an MCP key: whose AI policy allows AI)
    researcher.studies ? inArray(studiesTable.id, researcher.studies) : undefined,
    researcher.scopes
      ? researcher.via === "mcp"
        ? ne(studiesTable.aiLevel, "none")
        : sql`'studies:read' = ANY(${studiesTable.keyScopes})`
      : undefined,
  );
}

/** The studies that `q` finds: by name, or by id. */
function studiesMatching(q: string): SQL | undefined {
  if (q === "") return undefined;
  const id = idIn(q);
  return or(holds(studiesTable.name, q), id === null ? undefined : eq(studiesTable.id, id));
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
