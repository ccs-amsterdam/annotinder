import { Hono } from "hono";
import { LogPageQuerySchema } from "@annotinder/contracts";
import type { Server, Env } from "../context.js";
import { parseQuery } from "../shared/request.js";
import { studyHistory as historyPage } from "../shared/studyChanges.js";
import { requireStudyUser } from "./auth.js";

// The study's history (shared/studyChanges.ts): who changed what, and how.
// Everyone with a role in the study reads it; a key needs `studies:read`.
export function studyHistory(server: Server): Hono<Env> {
  const app = new Hono<Env>();

  app.get("/study/:studyId/history", requireStudyUser(server, "READ"), async (c) =>
    c.json(await historyPage(server.db, c.get("studyId"), parseQuery(c, LogPageQuerySchema))),
  );

  return app;
}
