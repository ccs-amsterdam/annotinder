import { Hono } from "hono";
import { DistributionWriteSchema } from "@annotinder/contracts";
import type { Server, Env } from "../context.js";
import { requireStudyUser } from "./auth.js";
import { getDistribution, putDistribution } from "../shared/distribution.js";
import { whoCodes } from "../shared/studies.js";
import { parseJson } from "../shared/request.js";

// Which units coders get (contracts distribution.ts): the Coders page saves
// the draft; deploying applies it.
export function distribution(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  app.get("/study/:studyId/distribution", requireStudyUser(server, "READ", "studies:read"), async (c) =>
    c.json(await getDistribution(db, c.get("studyId"))),
  );

  app.put("/study/:studyId/distribution", requireStudyUser(server, "WRITE"), async (c) => {
    const body = await parseJson(c, DistributionWriteSchema);
    const studyId = c.get("studyId");
    await putDistribution(db, studyId, body, (await whoCodes(db, studyId)).kind);
    return c.json(await getDistribution(db, studyId));
  });

  return app;
}
