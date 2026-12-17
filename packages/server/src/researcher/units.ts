import { Hono } from "hono";
import { pageOfRows } from "../shared/paging.js";
import {
  CODER_SET,
  DEFAULT_LIST_LIMIT,
  ListQuerySchema,
  QueryFlagSchema,
  UnitsCreateBodySchema,
  UnitsRestoreBodySchema,
  addedFields,
  checkUnitData,
  fieldUsage,
  isMediaKind,
  type UnitData,
  type UnitField,
} from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { designVersionItems } from "../shared/designVersions.js";
import type { Server, Env } from "../context.js";
import { requireStudyUser } from "./auth.js";
import { checkUnitUpload } from "../shared/limits.js";
import {
  draftUnits,
  getUnitFields,
  latestDesignVersion,
  saveUnits,
  setUnitFields,
  draftUnitMetas,
  toUnitResponse,
  unitCount,
} from "../shared/units.js";
import { parseJson, parseQuery } from "../shared/request.js";
import { noteChange } from "../shared/studyChanges.js";
import { putUploadedSets } from "../shared/uploadSets.js";
import { coderIdsOf } from "../shared/studyCoders.js";
import { maySeeCoderDetails } from "./coders.js";

/**
 * The unit fields after an upload: the declared ones and the columns it
 * adds. The first upload (no units yet) takes its types from the values: of
 * the declared fields it keeps only those it lacks that the design uses,
 * and declared descriptions stay.
 */
async function uploadFields(
  db: Db,
  studyId: number,
  declared: UnitField[],
  units: { data: UnitData }[],
  /** Types the upload gives for new columns (`UnitsCreateBody.fields`). */
  given: UnitField[] = [],
): Promise<{ fields: UnitField[] } | { error: string }> {
  let known = declared;
  const latest = await latestDesignVersion(db, studyId);
  if ((await unitCount(db, studyId)) === 0) {
    const used = latest ? fieldUsage(designVersionItems(latest)) : new Map();
    const uploaded = new Set(units.flatMap((u) => Object.keys(u.data)));
    known = declared.filter((f) => used.has(f.name) && !uploaded.has(f.name));
  }
  const added = addedFields(
    units.map((u) => u.data),
    known,
  );
  if ("error" in added) return added;
  const withDeclaredDescription = (f: UnitField) => {
    const description = declared.find((d) => d.name === f.name)?.description;
    return description ? { ...f, description } : f;
  };
  // A new column of text can be given as links (image, audio, video): checkUnitData checks every value
  const withGivenType = (f: UnitField): UnitField => {
    const type = given.find((g) => g.name === f.name)?.type;
    return type && f.type === "text" && isMediaKind(type) ? { ...f, type } : f;
  };
  return { fields: [...known, ...added.fields.map(withGivenType).map(withDeclaredDescription)] };
}

export function units(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  // Ids, data hashes and whether coded and deployed; never data or coders: studies:read
  // (MCP's set_sets maps the researcher's unit ids to these ids with it). `removed`: the removed units.
  app.get("/study/:studyId/units", requireStudyUser(server, "READ", "studies:read"), async (c) => {
    const {
      after,
      limit = DEFAULT_LIST_LIMIT,
      removed,
    } = parseQuery(c, ListQuerySchema.extend({ removed: QueryFlagSchema }));
    const metas = await draftUnitMetas(db, c.get("studyId"), { after, limit: limit + 1 }, removed);
    return c.json(pageOfRows("units", metas, limit));
  });

  // Removed units back into the draft (docs/architecture.md §8.4) with their
  // last content, in the study's unit fields (null where it has none); not
  // their sets. From the next deploy coders get them again.
  app.post("/study/:studyId/units/restore", requireStudyUser(server, "WRITE"), async (c) => {
    const { ids } = await parseJson(c, UnitsRestoreBodySchema);
    const studyId = c.get("studyId");
    const removed = await draftUnits(db, studyId, { ids, removed: true });
    const found = new Set(removed.map((u) => u.id));
    const missing = ids.filter((id) => !found.has(id));
    if (missing.length > 0)
      return c.json({ error: `Not removed units of this study: ${missing.slice(0, 10).join(", ")}` }, 404);
    const fields = await getUnitFields(db, studyId);
    const restored = removed.map((u) => ({
      externalId: u.externalId,
      data: Object.fromEntries(fields.map((f) => [f.name, u.data[f.name] ?? null])),
    }));
    for (const unit of restored) {
      const problem = checkUnitData(unit.data, fields);
      if (problem) return c.json({ error: `Unit '${unit.externalId}': ${problem}; upload it again instead` }, 400);
    }
    await checkUnitUpload(db, studyId, restored, restored.length);
    const rows = await db.transaction(async (tx) => {
      const saved = await saveUnits(tx, studyId, restored);
      return draftUnits(tx, studyId, { ids: [...saved.values()] });
    });
    noteChange(c, "units_restored", { units: rows.length });
    return c.json(rows.map(toUnitResponse));
  });

  // Into the draft (docs/architecture.md §8.4): coders get the units when they
  // are deployed. All or nothing: every unit must fit the design's unit
  // fields (§3), and existing units may only be replaced with `overwrite`.
  // New columns are added to the draft design's fields (units already stored
  // have no value for them); every declared field must be given (null for
  // empty). The first upload (no units yet) takes its types from the values,
  // and drops declared fields it lacks that the design doesn't use. A unit's
  // set cells (`sets`) replace its sets in those set columns of the draft.
  app.post("/study/:studyId/units", requireStudyUser(server, "WRITE"), async (c) => {
    const body = await parseJson(c, UnitsCreateBodySchema);
    const studyId = c.get("studyId");
    const { overwrite, overwriteCoded, units } = body;

    const declared = await getUnitFields(db, studyId);
    const upload = await uploadFields(db, studyId, declared, units, body.fields);
    if ("error" in upload) return c.json({ error: upload.error }, 400);
    const { fields } = upload;
    for (const unit of units) {
      const problem = checkUnitData(unit.data, fields);
      if (problem) return c.json({ error: `Unit '${unit.externalId}': ${problem}` }, 400);
    }

    const existingRows = await draftUnits(db, studyId, { externalIds: units.map((u) => u.externalId) });
    const existing = new Map(existingRows.map((row) => [row.externalId, row]));
    await checkUnitUpload(
      db,
      studyId,
      units,
      new Set(units.filter((u) => !existing.has(u.externalId)).map((u) => u.externalId)).size,
    );
    for (const unit of units) {
      const row = existing.get(unit.externalId);
      if (!row) continue;
      if (row.coded && !overwriteCoded) {
        return c.json(
          {
            error: `Unit '${unit.externalId}' was coded; replacing it needs overwriteCoded: true (its answers keep the version their coders saw)`,
          },
          409,
        );
      }
      if (!overwrite && !overwriteCoded) {
        return c.json({ error: `Unit '${unit.externalId}' already exists (set overwrite: true to replace)` }, 409);
      }
    }

    const coderIdOf = units.some((u) => u.sets?.[CODER_SET])
      ? await coderIdsOf(db, studyId, maySeeCoderDetails(c))
      : () => undefined;
    const created = await db.transaction(async (tx) => {
      if (JSON.stringify(fields) !== JSON.stringify(declared)) await setUnitFields(tx, studyId, fields);
      const ids = await saveUnits(tx, studyId, units);
      const cells = units.map((u) => ({ unitId: ids.get(u.externalId)!, externalId: u.externalId, sets: u.sets }));
      await putUploadedSets(tx, studyId, cells, coderIdOf);
      const rows = await draftUnits(tx, studyId, { ids: [...ids.values()] });
      const byId = new Map(rows.map((r) => [r.id, r]));
      return units.map((u) => toUnitResponse(byId.get(ids.get(u.externalId)!)!));
    });
    noteChange(c, "units_uploaded", { units: units.length, replaced: existing.size });
    return c.json(created, 201);
  });

  return app;
}
