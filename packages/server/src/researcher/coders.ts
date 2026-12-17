import type { Context } from "hono";
import { Hono } from "hono";
import {
  CoderPatchSchema,
  CodersCreateSchema,
  CoderDeletionsQuerySchema,
  CodersQuerySchema,
  CodersUpdateSchema,
  CoderUnitsAssignSchema,
  AssignmentsImportSchema,
  DEFAULT_LIST_LIMIT,
  SessionsQuerySchema,
  DeleteCodersSchema,
  DeletionSearchSchema,
  type CoderPatch,
  type CoderProgress,
  type CoderResponse,
} from "@annotinder/contracts";
import { pageOfRows } from "../shared/paging.js";
import type { Server, Env } from "../context.js";
import { mayUse, requireStudySensitive, requireStudyUser } from "./auth.js";
import { coderUnits, listCoderProgress, sessionsWhere, showsSessionEmails } from "../shared/progress.js";
import { deleteCoders, listCoderDeletions, postponeDeletion, searchDeletions } from "../shared/coderDeletion.js";
import { HttpError } from "../shared/http.js";
import { removeResultsExports } from "../shared/resultsExport.js";
import {
  TakenByOtherCoders,
  createCoders,
  findCoder,
  listCoders,
  unassignedUnits,
  updateCoder,
  updateCoders,
  type CoderListOptions,
} from "../shared/studyCoders.js";
import { idParam, parseJson, parseQuery } from "../shared/request.js";
import { noteChange } from "../shared/studyChanges.js";
import { assignCoderUnits } from "../shared/coderAssignment.js";
import { importAssignments } from "../shared/importAssignments.js";
import { makeClaimLink } from "../shared/claimLinks.js";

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
 * A session without what its coder answered or brought along: their
 * coder-level answers and the session's values (URL parameters can say who
 * they are). For a key without `results:read`.
 */
const withoutValues = (session: CoderProgress): CoderProgress => ({ ...session, variables: {}, session: {} });

/**
 * Runs `work`. A refusal for a name, email address or participant id
 * another coder has already names it only to who may see coders' details:
 * to others it would tell that someone is a coder.
 */
async function namingTakenWithDetails<T>(c: Context<Env>, work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (e) {
    if (!(e instanceof TakenByOtherCoders) || maySeeCoderDetails(c)) throw e;
    throw new HttpError(409, "Another coder of this study has this name, email address or participant id", e.code);
  }
}

/**
 * Changing a coder's name or email address (personal data, and what a
 * coder signs in with) needs coders' details (403
 * `insufficient_scope`); a pseudo-ID only `studies:write`.
 */
function checkMayChangeDetails(c: Context<Env>, patch: CoderPatch): void {
  if (patch.name === undefined && patch.email === undefined) return;
  if (maySeeCoderDetails(c)) return;
  throw new HttpError(
    403,
    "Changing a coder's name or email address needs the scopes coders:details and results:read",
    "insufficient_scope",
  );
}

/**
 * A page of the coders (the list is in the order they were made): `rows`
 * are the first `limit + 1` after the coder `after`; `next` when more follow.
 */
function coderPage(rows: CoderResponse[], limit: number) {
  const page = rows.slice(0, limit);
  const more = rows.length > limit;
  return { coders: page, ...(more ? { next: page[page.length - 1]!.coder } : {}) };
}

/** The study's coders (however they joined), their sessions' progress, and deleting them. */
export function coders(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();
  // With whether each has the coding screen open (shared/coderEvents.ts)
  const listed = async (studyId: number, only: CoderListOptions): Promise<CoderResponse[]> =>
    (await listCoders(db, studyId, only)).map((row) => ({
      ...row,
      codingNow: server.coderEvents.isCodingNow(studyId, row.coder),
    }));

  app.get("/study/:studyId/coders", requireStudyUser(server, "READ", "studies:read"), async (c) => {
    const studyId = c.get("studyId");
    const { details = false, after, limit = DEFAULT_LIST_LIMIT } = parseQuery(c, CodersQuerySchema);
    if (details && !maySeeCoderDetails(c)) return c.json({ error: "You can't see coders' personal data" }, 403);
    if (after !== undefined && !(await findCoder(db, studyId, after)))
      throw new HttpError(400, `after: no coder ${after} in this list (start again without after)`);
    const rows = await listed(studyId, { details, after, limit: limit + 1 });
    return c.json({ ...coderPage(rows, limit), unassigned: await unassignedUnits(db, studyId) });
  });

  app.post("/study/:studyId/coders", requireStudyUser(server, "WRITE", "studies:write"), async (c) => {
    const body = await parseJson(c, CodersCreateSchema);
    const studyId = c.get("studyId");
    const ids = await namingTakenWithDetails(c, () => db.transaction((tx) => createCoders(tx, studyId, body)));
    noteChange(c, "coders_added", { count: ids.length });
    const made = new Map((await listed(studyId, { ids, details: maySeeCoderDetails(c) })).map((m) => [m.coder, m]));
    return c.json({ coders: ids.map((id) => made.get(id)!) }, 201);
  });

  // Whether these coders are blocked, and their own most units: at once, also while they code
  app.post("/study/:studyId/coders/update", requireStudyUser(server, "WRITE", "studies:write"), async (c) => {
    const body = await parseJson(c, CodersUpdateSchema);
    const studyId = c.get("studyId");
    await db.transaction((tx) => updateCoders(tx, studyId, body));
    noteChange(c, "coder_changed", { count: body.coders.length });
    const ids = [...new Set(body.coders)];
    // Their coding screens ask again (shared/coderEvents.ts)
    if (body.blocked !== undefined)
      server.coderEvents.send(studyId, { type: "access", change: body.blocked ? "blocked" : "unblocked" }, ids);
    return c.json({ coders: await listed(studyId, { ids, details: maySeeCoderDetails(c) }) });
  });

  app.patch("/study/:studyId/coders/:coder", requireStudyUser(server, "WRITE", "studies:write"), async (c) => {
    const patch = await parseJson(c, CoderPatchSchema);
    const studyId = c.get("studyId");
    const coder = c.req.param("coder")!;
    checkMayChangeDetails(c, patch);
    await namingTakenWithDetails(c, () => db.transaction((tx) => updateCoder(tx, studyId, coder, patch)));
    const [updated] = await listed(studyId, { ids: [coder], details: maySeeCoderDetails(c) });
    return c.json(updated);
  });

  // A claim link for a team's coder not linked to an account: it names who joins as the coder, as their address does
  app.post(
    "/study/:studyId/coders/:coder/claim-link",
    requireStudyUser(server, "WRITE", "studies:write"),
    async (c) => {
      if (!maySeeCoderDetails(c))
        throw new HttpError(
          403,
          "A claim link names who joins as the coder: it needs the scopes coders:details and results:read",
          "insufficient_scope",
        );
      const studyId = c.get("studyId");
      const coder = c.req.param("coder")!;
      return c.json(await db.transaction((tx) => makeClaimLink(tx, studyId, coder)));
    },
  );

  // Units added to coders or taken away, in the draft's coder set (all or nothing)
  app.post("/study/:studyId/coders/assign", requireStudyUser(server, "WRITE", "studies:write"), async (c) => {
    const body = await parseJson(c, CoderUnitsAssignSchema);
    const studyId = c.get("studyId");
    await db.transaction((tx) => assignCoderUnits(tx, studyId, body));
    return c.body(null, 204);
  });

  // "Import assignments": the draft's coder set from rows of unit id, email address and order.
  // The coder set then tells which coder has an address: only for who may see coders' details.
  app.post("/study/:studyId/coders/assignments", requireStudyUser(server, "WRITE", "studies:write"), async (c) => {
    if (!maySeeCoderDetails(c))
      throw new HttpError(
        403,
        "Importing assignments names coders by email address: it needs the scopes coders:details and results:read",
        "insufficient_scope",
      );
    const { rows } = await parseJson(c, AssignmentsImportSchema);
    const studyId = c.get("studyId");
    await db.transaction((tx) => importAssignments(tx, studyId, rows));
    return c.body(null, 204);
  });

  app.get("/study/:studyId/coders/units", requireStudyUser(server, "READ", "studies:read"), async (c) =>
    c.json({ coders: await coderUnits(db, c.get("studyId")) }),
  );

  app.post(
    "/study/:studyId/coders/delete",
    requireStudyUser(server, "ADMIN", ["studies:write", "results:read"]),
    requireStudySensitive(server),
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
    const { after, limit = DEFAULT_LIST_LIMIT, kept } = parseQuery(c, CoderDeletionsQuerySchema);
    const details = maySeeCoderDetails(c);
    // Who may not see coders' details is never shown a participant id: none was kept, as far as they know
    if (kept && !details) return c.json({ deletions: [] });
    const rows = await listCoderDeletions(db, c.get("studyId"), { after, limit: limit + 1, kept });
    const shown = details ? rows : rows.map((d) => ({ ...d, participantId: null }));
    return c.json(pageOfRows("deletions", shown, limit));
  });

  app.post("/study/:studyId/coders/deletions/search", requireStudyUser(server, "READ", "results:read"), async (c) => {
    if (!maySeeCoderDetails(c)) return c.json({ error: "You can't see coders' personal data" }, 403);
    const { participantIds } = await parseJson(c, DeletionSearchSchema);
    return c.json(await searchDeletions(db, c.get("studyId"), participantIds));
  });

  app.get("/study/:studyId/sessions", requireStudyUser(server, "READ", "studies:read"), async (c) => {
    const studyId = c.get("studyId");
    const query = parseQuery(c, SessionsQuerySchema);
    const { after, limit = DEFAULT_LIST_LIMIT } = query;
    const details = maySeeCoderDetails(c);
    const where = sessionsWhere(query, { details, emails: details && (await showsSessionEmails(db, studyId)) });
    const sessions = await listCoderProgress(db, studyId, { after, limit: limit + 1, where });
    const withAnswers = mayUse(c, "results:read") ? sessions : sessions.map(withoutValues);
    const shown = details ? withAnswers : withAnswers.map((s) => ({ ...s, email: undefined }));
    return c.json(pageOfRows("sessions", shown, limit));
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
