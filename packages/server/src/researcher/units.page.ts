import { Hono } from "hono";
import type { Server, Env } from "../context.js";
import { QueryFlagSchema, UnitFilterParamSchema, UnitFiltersSchema, type UnitPage } from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { requireStudyUser } from "./auth.js";
import { parseQuery } from "../shared/request.js";
import { listSetGroups } from "../shared/sets.js";
import { filteredUnitIds } from "../shared/unitFilter.js";
import { draftUnits, toUnitResponse, unitCount } from "../shared/units.js";

const MAX_PAGE = 200;

/** A page of these units (draft or `removed`), in this order, and how many they are. */
async function pageOfUnits(
  db: Db,
  studyId: number,
  all: number[],
  { offset, limit, removed }: { offset: number; limit: number; removed?: boolean },
): Promise<UnitPage> {
  const ids = all.slice(offset, offset + limit);
  const rows = ids.length ? await draftUnits(db, studyId, { ids, removed }) : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  return { total: all.length, units: ids.flatMap((id) => (byId.has(id) ? [toUnitResponse(byId.get(id)!)] : [])) };
}

// Static path: mounted before units.$id.ts so `/study/:studyId/units/page` is not read as a unit id.
// A page of the draft's units with data: all by id, the ones with the researcher's unit ids
// given (`units`, repeated), or one set's (`column`, `set`) in its order; with `filter`
// (JSON, contracts unitFilter.ts) only those whose columns meet it. `removed`: the removed
// units instead (by id, with `filter`), with their last content.
export function unitsPage(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  app.get("/study/:studyId/units/page", requireStudyUser(server, "READ", "units:read"), async (c) => {
    const studyId = c.get("studyId");
    const offset = Math.max(0, Number(c.req.query("offset") ?? 0) || 0);
    const limit = Math.min(MAX_PAGE, Math.max(1, Number(c.req.query("limit") ?? 50) || 50));
    const column = c.req.query("column");
    const setName = c.req.query("set");

    const {
      units: externalIds,
      filter = [],
      removed,
    } = parseQuery(
      c,
      UnitFiltersSchema.pick({ units: true })
        .extend({ filter: UnitFilterParamSchema.optional(), removed: QueryFlagSchema })
        .passthrough(),
    );
    if (removed) {
      if (filter.length === 0) {
        const rows = await draftUnits(db, studyId, { limit, offset, removed });
        return c.json({ total: await unitCount(db, studyId, removed), units: rows.map(toUnitResponse) });
      }
      const ids = await filteredUnitIds(db, studyId, filter, removed);
      return c.json(await pageOfUnits(db, studyId, ids, { offset, limit, removed }));
    }
    if (externalIds) {
      const rows = await draftUnits(db, studyId, { externalIds });
      return c.json({ total: rows.length, units: rows.slice(offset, offset + limit).map(toUnitResponse) });
    }
    const set =
      column && setName
        ? (await listSetGroups(db, studyId)).find((g) => g.name === column)?.sets.find((s) => s.name === setName)
        : undefined;
    if (column && setName && !set) return c.json({ error: `Set '${setName}' of column '${column}' not found` }, 404);
    if (filter.length === 0 && !set) {
      const rows = await draftUnits(db, studyId, { limit, offset });
      return c.json({ total: await unitCount(db, studyId), units: rows.map(toUnitResponse) });
    }
    const matching = filter.length > 0 ? new Set(await filteredUnitIds(db, studyId, filter)) : null;
    const ids = set ? set.unitIds.filter((id) => !matching || matching.has(id)) : [...matching!];
    return c.json(await pageOfUnits(db, studyId, ids, { offset, limit }));
  });

  return app;
}
