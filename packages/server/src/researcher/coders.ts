import type { Context } from "hono";
import { Hono } from "hono";
import {
  CoderPatchSchema,
  CodersCreateSchema,
  CodersQuerySchema,
  DEFAULT_LIST_LIMIT,
  DeleteCodersSchema,
  DeletionSearchSchema,
  type CoderResponse,
} from "@annotinder/contracts";
import { listPage } from "../shared/paging.js";
import type { Server, Env } from "../context.js";
import { requireSensitive, requireStudyUser } from "./auth.js";
import { coderUnits, listCoderProgress } from "../shared/progress.js";
import { deleteCoders, listCoderDeletions, postponeDeletion, searchDeletions } from "../shared/coderDeletion.js";
import { HttpError } from "../shared/http.js";
import { removeResultsExports } from "../shared/resultsExport.js";
import { createCoders, listCoders, unassignedUnits, updateCoder } from "../shared/studyCoders.js";
import { idParam, parseJson, parseQuery } from "../shared/request.js";
import { noteChange } from "../shared/studyChanges.js";

/**
 * Whether the request may see coders' personal data (their names, email
 * addresses and participant ids): who has a role in the study (the route
 * checked that); through an API key only with the scopes `coders:details`
 * and `results:read` in the study (never an assistant's: the MCP endpoint
 * names coders by their id).
 */
export function maySeeCoderDetails(c: Context<Env>): boolean {
  if (c.get("studyUser") === undefined) return false;
  const { scopes, via } = c.get("researcher");
  if (via === "mcp") return false;
  return scopes === null || (scopes.includes("coders:details") && scopes.includes("results:read"));
}

/**
 * A page of the coders: the ones after the coder `after` (the list is in
 * the order they were made), at most `limit`; `next` when more follow.
 */
function coderPage(items: CoderResponse[], after: string | undefined, limit: number) {
  const start = after === undefined ? 0 : items.findIndex((c) => c.coder === after) + 1;
  if (start === 0 && after !== undefined)
    throw new HttpError(400, `after: no coder ${after} in this list (start again without after)`);
  const page = items.slice(start, start + limit);
  const more = start + limit < items.length;
  return { coders: page, ...(more ? { next: page[page.length - 1]!.coder } : {}) };
}

/** The study's coders (expert and crowd), their sessions' progress, and deleting them. */
export function coders(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  app.get("/study/:studyId/coders", requireStudyUser(server, "READ", "studies:read"), async (c) => {
    const studyId = c.get("studyId");
    const { kind, details = false, after, limit = DEFAULT_LIST_LIMIT } = parseQuery(c, CodersQuerySchema);
    if (details && !maySeeCoderDetails(c)) return c.json({ error: "You can't see coders' personal data" }, 403);
    const page = coderPage(await listCoders(db, studyId, { kind, details }), after, limit);
    return c.json({ ...page, unassigned: await unassignedUnits(db, studyId) });
  });

  app.post(
    "/study/:studyId/coders",
    requireStudyUser(server, "WRITE", "studies:write"),
    async (c) => {
      const body = await parseJson(c, CodersCreateSchema);
      const studyId = c.get("studyId");
      const ids = await db.transaction((tx) => createCoders(tx, studyId, body));
      noteChange(c, "coders_added", { count: ids.length });
      const made = new Map(
        (await listCoders(db, studyId, { ids, details: maySeeCoderDetails(c) })).map((m) => [m.coder, m]),
      );
      return c.json({ coders: ids.map((id) => made.get(id)!) }, 201);
    },
  );

  app.patch(
    "/study/:studyId/coders/:coder",
    requireStudyUser(server, "WRITE", "studies:write"),
    async (c) => {
      const patch = await parseJson(c, CoderPatchSchema);
      const studyId = c.get("studyId");
      const coder = c.req.param("coder")!;
      await db.transaction((tx) => updateCoder(tx, studyId, coder, patch));
      const [updated] = await listCoders(db, studyId, { ids: [coder], details: maySeeCoderDetails(c) });
      return c.json(updated);
    },
  );

  app.get("/study/:studyId/coders/units", requireStudyUser(server, "READ", "studies:read"), async (c) =>
    c.json({ coders: await coderUnits(db, c.get("studyId")) }),
  );

  app.post(
    "/study/:studyId/coders/delete",
    requireStudyUser(server, "ADMIN", ["studies:write", "results:read"]),
    requireSensitive(server),
    async (c) => {
      const body = await parseJson(c, DeleteCodersSchema);
      const studyId = c.get("studyId");
      const result = await deleteCoders(db, studyId, body, c.get("researcher").email);
      // By their random ids only (never names or addresses)
      const deleted = { count: result.coders.length, sessions: result.sessionIds.length, answers: result.answers };
      noteChange(c, "coders_deleted", { ...deleted, coders: result.coders });
      // A results export made before holds their answers: its download link stops working
      await removeResultsExports(server.files, studyId);
      // A deleted coder's units left the deployed coder set: the runtimes read it again
      if (result.coders.length > 0) await server.deployments.bumpRevision(studyId);
      return c.json(result);
    },
  );

  app.get("/study/:studyId/coders/deletions", requireStudyUser(server, "READ", "results:read"), async (c) => {
    const deletions = await listCoderDeletions(db, c.get("studyId"));
    return c.json(maySeeCoderDetails(c) ? deletions : deletions.map((d) => ({ ...d, participantId: null })));
  });

  app.post("/study/:studyId/coders/deletions/search", requireStudyUser(server, "READ", "results:read"), async (c) => {
    if (!maySeeCoderDetails(c)) return c.json({ error: "You can't see coders' personal data" }, 403);
    const { participantIds } = await parseJson(c, DeletionSearchSchema);
    return c.json(await searchDeletions(db, c.get("studyId"), participantIds));
  });

  app.get("/study/:studyId/sessions", requireStudyUser(server, "READ", "studies:read"), async (c) => {
    const sessions = await listCoderProgress(db, c.get("studyId"));
    const shown = maySeeCoderDetails(c) ? sessions : sessions.map((s) => ({ ...s, email: undefined }));
    return c.json(listPage(c, "sessions", shown));
  });

  app.post(
    "/study/:studyId/sessions/:id/deletion-request/postpone",
    requireStudyUser(server, "ADMIN", ["studies:write", "results:read"]),
    async (c) => {
      if (!(await postponeDeletion(db, c.get("studyId"), idParam(c, "id"))))
        return c.json({ error: "No deletion request for this coder" }, 404);
      return c.body(null, 204);
    },
  );

  return app;
}
