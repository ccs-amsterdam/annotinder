import { Hono } from "hono";
import { DistributionWriteSchema } from "@annotinder/contracts";
import type { Server, Env } from "../context.js";
import { requireStudyUser } from "./auth.js";
import { getDistribution, putDistribution } from "../shared/distribution.js";
import { coderChanges } from "../shared/coderChanges.js";
import { draftJoin } from "../shared/join.js";
import { parseJson } from "../shared/request.js";

// Which units coders get (contracts distribution.ts): the Coders page saves
// the draft; deploying applies it to new coders, and to the coders who are
// in what the researchers chose for them (shared/coderChanges.ts).
export function distribution(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  app.get("/study/:studyId/distribution", requireStudyUser(server, "READ", "studies:read"), async (c) =>
    c.json(await getDistribution(db, c.get("studyId"))),
  );

  app.put("/study/:studyId/distribution", requireStudyUser(server, "WRITE"), async (c) => {
    const body = await parseJson(c, DistributionWriteSchema);
    const studyId = c.get("studyId");
    await db.transaction(async (tx) => putDistribution(tx, studyId, body, await draftJoin(tx, studyId)));
    return c.json(await getDistribution(db, studyId));
  });

  // What saving or deploying the draft settings does to the coders who are in
  app.get("/study/:studyId/coder-changes", requireStudyUser(server, "READ", "studies:read"), async (c) =>
    c.json(await coderChanges(db, c.get("studyId"))),
  );

  return app;
}
