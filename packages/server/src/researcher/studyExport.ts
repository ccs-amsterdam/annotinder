import { Hono } from "hono";
import type { Server, Env } from "../context.js";
import { mayUse, requireResearcher, requireStudySensitive, requireStudyUser } from "./auth.js";
import { addToKeyStudies, checkNewStudy } from "./study.js";
import { toStudyResponse } from "../shared/studies.js";
import { deployedJoin } from "../shared/join.js";
import { exportStudy, importStudy } from "../shared/studyExport.js";
import { securityLog } from "../shared/securityLog.js";
import { recordedAddress } from "../shared/clientAddress.js";
import { noteChange } from "../shared/studyChanges.js";
import { fileDate, fileNamePart } from "../shared/files.js";

// Study exports (shared/studyExport.ts): the whole study, coders and answers
// included, to restore it or move it to another server. Exporting is the
// study ADMIN's, and sensitive (it holds coders' data); importing makes a new
// study, owned by the importer, its deployment paused for a key without
// `studies:deploy`.
export function studyExports(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  app.post("/study/import", requireResearcher(server, { role: "researcher", scope: "studies:create" }), async (c) => {
    const researcher = c.get("researcher");
    await checkNewStudy(db, researcher);
    const bytes = Buffer.from(await c.req.arrayBuffer());
    const study = await db.transaction((tx) =>
      importStudy(tx, bytes, {
        ownerId: researcher.userId,
        // Development headers keep the bootstrap rule (a study without user roles is open)
        ownerIsAdmin: !researcher.devRole,
        name: c.req.query("name"),
        coders: c.req.query("coders") !== "false",
        // Coders get it only from who may deploy
        paused: !mayUse(c, "studies:deploy"),
      }),
    );
    await addToKeyStudies(db, researcher, study.id);
    noteChange(c, "study_imported", { coders: c.req.query("coders") !== "false" }, study.id);
    return c.json(toStudyResponse(study, await deployedJoin(db, study.id)), 201);
  });

  app.get("/study/:studyId/export", requireStudyUser(server, "ADMIN"), requireStudySensitive(server), async (c) => {
    const studyId = c.get("studyId");
    const { name, bytes } = await exportStudy(db, studyId);
    const address = recordedAddress(c, server.trustProxy);
    await securityLog(db, c.get("researcher").userId, "study_exported", { studyId }, address);
    const file = `${fileNamePart(name) || "study"}_${fileDate()}.annotinder.gz`;
    return c.body(new Uint8Array(bytes), 200, {
      "content-type": "application/gzip",
      "content-disposition": `attachment; filename="${file}"`,
    });
  });

  return app;
}
