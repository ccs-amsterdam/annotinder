import { Hono } from "hono";
import { DistributionWriteSchema } from "@annotinder/contracts";
import type { Server, Env } from "../context.js";
import { requireStudyUser } from "./auth.js";
import { getDistribution } from "../shared/distribution.js";
import { saveDistribution } from "../shared/coderAssignment.js";
import { parseJson } from "../shared/request.js";

// Which units coders get (contracts distribution.ts): the Coders page saves
// the draft; deploying applies it. A team switching ways keeps only the
// units its coders coded (shared/coderAssignment.ts).
export function distribution(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  app.get("/study/:studyId/distribution", requireStudyUser(server, "READ", "studies:read"), async (c) =>
    c.json(await getDistribution(db, c.get("studyId"))),
  );

  app.put("/study/:studyId/distribution", requireStudyUser(server, "WRITE"), async (c) => {
    const body = await parseJson(c, DistributionWriteSchema);
    const studyId = c.get("studyId");
    await db.transaction((tx) => saveDistribution(tx, studyId, body));
    return c.json(await getDistribution(db, studyId));
  });

  return app;
}
