import { Hono } from "hono";
import type { Server, Env } from "../context.js";
import { requireStudyUser } from "./auth.js";
import { draftUnits, removeUnit, toUnitResponse } from "../shared/units.js";
import { idParam } from "../shared/request.js";
import { noteChange } from "../shared/studyChanges.js";

export function unit(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  const findDraftUnit = async (studyId: number, id: number) => (await draftUnits(db, studyId, { ids: [id] }))[0];

  // A unit of the draft, or a removed one
  app.get("/study/:studyId/units/:id", requireStudyUser(server, "READ", "units:read"), async (c) => {
    const studyId = c.get("studyId");
    const id = idParam(c, "id");
    const row = (await findDraftUnit(studyId, id)) ?? (await draftUnits(db, studyId, { ids: [id], removed: true }))[0];
    if (!row) return c.json({ error: "Unit not found" }, 404);
    return c.json(toUnitResponse(row));
  });

  app.delete("/study/:studyId/units/:id", requireStudyUser(server, "WRITE"), async (c) => {
    const studyId = c.get("studyId");
    const id = idParam(c, "id");
    const existing = await findDraftUnit(studyId, id);
    if (!existing) return c.json({ error: "Unit not found" }, 404);
    // Out of the draft: deployed versions and answers keep it, removed (docs/architecture.md §8.4).
    const done = await db.transaction((tx) => removeUnit(tx, studyId, id));
    noteChange(c, done === "removed" ? "unit_removed" : "unit_deleted", { unitId: id });
    return c.body(null, 204);
  });

  return app;
}
