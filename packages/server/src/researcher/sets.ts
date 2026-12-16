import { Hono } from "hono";
import {
  DivideUnitsSchema,
  SetGroupWriteSchema,
  SetsFromColumnSchema,
  TEST_SET,
  type ApiScope,
} from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import type { Server, Env } from "../context.js";
import { requireStudyUser } from "./auth.js";
import { deleteSetGroup, groupInUse, listSetGroups, putSetGroup, putSetGroupFromColumn } from "../shared/sets.js";
import { signInCoders } from "../shared/studyCoders.js";
import { parseJson } from "../shared/request.js";
import { changeTestUnits } from "../shared/coderAssignment.js";
import { divideUnitsInto } from "../shared/divideUnits.js";
import { maySeeCoderDetails } from "./coders.js";

// The set columns (docs/architecture.md §6): the draft's.
// Coders and links get them when they are deployed (docs/architecture.md §8.4).
/** Writes that read the units' data (set names from it, units found or ordered by it): a key needs `units:read` too. */
const UNIT_DATA_WRITE: ApiScope[] = ["studies:write", "units:read"];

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
    await db.transaction((tx) => whenTestUnits(tx, studyId, group, () => putSetGroup(tx, studyId, group, body.sets)));
    const stored = (await listSetGroups(db, studyId)).find((g) => g.name === group) ?? { name: group, sets: [] };
    return c.json(stored);
  });

  // Each value of a unit field a set; the field stays as it is
  app.post("/study/:studyId/sets/:group/from-column", requireStudyUser(server, "WRITE", UNIT_DATA_WRITE), async (c) => {
    const { column } = await parseJson(c, SetsFromColumnSchema);
    const studyId = c.get("studyId");
    const group = c.req.param("group")!;
    const coderIdOf = await coderIds(db, studyId, maySeeCoderDetails(c));
    await db.transaction((tx) =>
      whenTestUnits(tx, studyId, group, () => putSetGroupFromColumn(tx, studyId, group, column, coderIdOf)),
    );
    const stored = (await listSetGroups(db, studyId)).find((g) => g.name === group) ?? { name: group, sets: [] };
    return c.json(stored);
  });

  // Units divided over a column's sets (or the coders of the coder set), ordered and stratified by columns
  app.post("/study/:studyId/sets/:group/divide", requireStudyUser(server, "WRITE", UNIT_DATA_WRITE), async (c) => {
    const body = await parseJson(c, DivideUnitsSchema);
    const studyId = c.get("studyId");
    const group = c.req.param("group")!;
    const units = await db.transaction((tx) => divideUnitsInto(tx, studyId, group, body));
    return c.json({ units });
  });

  app.delete("/study/:studyId/sets/:group", requireStudyUser(server, "WRITE"), async (c) => {
    const studyId = c.get("studyId");
    const group = c.req.param("group")!;
    if (await groupInUse(db, studyId, group))
      return c.json({ error: `The design uses column '${group}': change it first` }, 409);
    const deleted = await db.transaction((tx) =>
      whenTestUnits(tx, studyId, group, () => deleteSetGroup(tx, studyId, group)),
    );
    if (!deleted) return c.json({ error: "Group not found" }, 404);
    return c.body(null, 204);
  });

  return app;
}

/** A change to a column: through `changeTestUnits` for `test_set` (former test units keep their coders). */
const whenTestUnits = <T>(db: Db, studyId: number, group: string, change: () => Promise<T>) =>
  group === TEST_SET ? changeTestUnits(db, studyId, change) : change();

/**
 * The id of the study's coder who signs in that a value names: by id, or
 * by email address (ignoring case) only for who may see coders' details
 * (`byEmail`): the coder set would tell others which coder has an address.
 */
async function coderIds(db: Db, studyId: number, byEmail: boolean): Promise<(value: string) => string | undefined> {
  const coders = await signInCoders(db, studyId);
  const ids = new Map<string, string>();
  for (const c of coders) {
    ids.set(c.coder, c.coder);
    if (byEmail && c.email) ids.set(c.email.toLowerCase(), c.coder);
  }
  return (value) => ids.get(value) ?? ids.get(value.toLowerCase());
}
