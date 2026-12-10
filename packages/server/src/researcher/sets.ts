import { Hono } from "hono";
import { AssignCoderSetSchema, SetGroupWriteSchema } from "@annotinder/contracts";
import type { Server, Env } from "../context.js";
import { requireStudyUser } from "./auth.js";
import { deleteSetGroup, groupInUse, listSetGroups, putSetGroup } from "../shared/sets.js";
import { parseJson } from "../shared/request.js";
import { assignCoderSet, listCoderSets, splitCoderSet } from "../shared/coderSets.js";

// The columns with a role (docs/architecture.md §6), stored as sets: the draft's.
// Coders and links get them when they are deployed (docs/architecture.md §8.4).
export function sets(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  // ?live=true: the deployed sets (what links and coders get)
  app.get("/study/:studyId/sets", requireStudyUser(server, "READ", "studies:read"), async (c) =>
    c.json(await listSetGroups(db, c.get("studyId"), c.req.query("live") === "true")),
  );

  app.put("/study/:studyId/sets/:group", requireStudyUser(server, "WRITE"), async (c) => {
    const body = await parseJson(c, SetGroupWriteSchema);
    const studyId = c.get("studyId");
    const group = c.req.param("group")!;
    const assigned = await db.transaction((tx) => putSetGroup(tx, studyId, group, body.sets));
    if (assigned) await server.deployments.bumpRevision(studyId);
    const stored = (await listSetGroups(db, studyId)).find((g) => g.name === group) ?? { name: group, sets: [] };
    return c.json(stored);
  });

  app.delete("/study/:studyId/sets/:group", requireStudyUser(server, "WRITE"), async (c) => {
    const studyId = c.get("studyId");
    const group = c.req.param("group")!;
    if (await groupInUse(db, studyId, group))
      return c.json({ error: `The design uses column '${group}': change it first` }, 409);
    const deleted = await db.transaction((tx) => deleteSetGroup(tx, studyId, group));
    if (!deleted) return c.json({ error: "Group not found" }, 404);
    return c.body(null, 204);
  });

  // The sets of coder_set and who has them: live, coders get a change right away
  app.get("/study/:studyId/coder-sets", requireStudyUser(server, "READ", "studies:read"), async (c) =>
    c.json(await listCoderSets(db, c.get("studyId"))),
  );

  app.put("/study/:studyId/coder-sets/:name", requireStudyUser(server, "WRITE"), async (c) => {
    const body = await parseJson(c, AssignCoderSetSchema);
    const studyId = c.get("studyId");
    const set = await db.transaction((tx) => assignCoderSet(tx, studyId, c.req.param("name")!, body.coder));
    await server.deployments.bumpRevision(studyId);
    return c.json(set);
  });

  app.post("/study/:studyId/coder-sets/:name/split", requireStudyUser(server, "WRITE"), async (c) => {
    const studyId = c.get("studyId");
    const set = await db.transaction((tx) => splitCoderSet(tx, studyId, c.req.param("name")!));
    await server.deployments.bumpRevision(studyId);
    return c.json(set);
  });

  return app;
}
