import { describe, expect, it } from "vitest";
import type { PendingChanges, UnitPage, UnitResponse, UnitVersionPage } from "@annotinder/contracts";
import { adminHeaders, coder, db, deployDrafts, draftUnit, redeploy, sentiment, server } from "./coderHarness.js";
import { query } from "./testDb.js";

// Removing a coded or deployed unit, and restoring it (docs/architecture.md §8.4).

const api = (path: string, init?: RequestInit) =>
  server.request(`/api/study/1${path}`, { headers: adminHeaders, ...init });
const json = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const res = await api(path, init);
  expect(res.status, await res.clone().text()).toBeLessThan(300);
  return (await res.json()) as T;
};
const pendingUnits = async () => (await json<PendingChanges>("/deployment/pending")).units;
const restore = (ids: number[]) => api("/units/restore", { method: "POST", body: JSON.stringify({ ids }) });
const currentVersions = (unitId: number) =>
  query(db, "SELECT id FROM unit_versions WHERE unit_id = $1 AND to_deploy IS NULL", [unitId]);
const removedPage = () => json<UnitPage>("/units/page?removed=true");

describe("removed units", () => {
  it("a coded unit: out of the study from the next deploy, its answers stay; restored, back from the next", async () => {
    await redeploy({});
    const c = coder("anna");
    const unit = (await c.next())!;
    expect((await c.submit(unit.id, sentiment("positive"))).status).toBe(200);
    const content = await draftUnit(unit.id);

    expect((await api(`/units/${unit.id}`, { method: "DELETE" })).status).toBe(204);
    const removed = await removedPage();
    expect(removed.total).toBe(1);
    expect(removed.units[0]).toMatchObject({ id: unit.id, coded: true, deployed: true, data: content.data });
    expect((await json<UnitPage>("/units/page")).units.map((u) => u.id)).not.toContain(unit.id);
    expect(await pendingUnits()).toMatchObject({ removed: 1, restored: 0 });

    await deployDrafts();
    expect(await currentVersions(unit.id)).toEqual([]);
    expect((await removedPage()).units[0]).toMatchObject({ id: unit.id, deployed: false });
    const versions = await json<UnitVersionPage>("/unit-versions");
    expect(versions.versions.find((v) => v.unitId === unit.id)).toMatchObject({ removed: true });
    expect(await query(db, "SELECT id FROM annotation_values WHERE unit_id = $1", [unit.id])).toHaveLength(1);

    const restored = await restore([unit.id]);
    expect(restored.status, await restored.clone().text()).toBe(200);
    expect(((await restored.json()) as UnitResponse[]).map((u) => [u.id, u.data])).toEqual([[unit.id, content.data]]);
    expect((await removedPage()).total).toBe(0);
    expect(await pendingUnits()).toMatchObject({ added: 0, restored: 1, removed: 0 });

    await deployDrafts();
    expect(await currentVersions(unit.id)).toHaveLength(1);
    const after = await json<UnitVersionPage>("/unit-versions");
    expect(after.versions.filter((v) => v.unitId === unit.id).every((v) => !v.removed)).toBe(true);
  });

  it("a unit never deployed nor coded is deleted", async () => {
    await redeploy({});
    const { data } = await draftUnit((await json<UnitPage>("/units/page")).units[0].id);
    const upload = await json<UnitResponse[]>("/units", {
      method: "POST",
      body: JSON.stringify({ units: [{ externalId: "fresh", data }] }),
    });
    expect(upload[0]).toMatchObject({ coded: false, deployed: false });
    expect((await api(`/units/${upload[0].id}`, { method: "DELETE" })).status).toBe(204);
    expect((await removedPage()).total).toBe(0);
    expect(await query(db, "SELECT id FROM units WHERE id = $1", [upload[0].id])).toEqual([]);
  });

  it("restores only removed units of the study", async () => {
    await redeploy({});
    const [unit] = (await json<UnitPage>("/units/page")).units;
    const res = await restore([unit.id]);
    expect([res.status, await res.json()]).toEqual([404, { error: `Not removed units of this study: ${unit.id}` }]);
  });

  it("uploading a removed unit restores it with the uploaded content", async () => {
    await redeploy({});
    const c = coder("ben");
    const unit = (await c.next())!;
    expect((await c.submit(unit.id, sentiment("negative"))).status).toBe(200);
    const { externalId, data } = await draftUnit(unit.id);
    expect((await api(`/units/${unit.id}`, { method: "DELETE" })).status).toBe(204);
    await json("/units", {
      method: "POST",
      body: JSON.stringify({ units: [{ externalId, data: { ...data, text: "again" } }] }),
    });
    expect((await removedPage()).total).toBe(0);
    expect((await draftUnit(unit.id)).data.text).toBe("again");
  });

  it("the study's history says removed and restored", async () => {
    await redeploy({});
    const c = coder("cleo");
    const unit = (await c.next())!;
    expect((await c.submit(unit.id, sentiment("positive"))).status).toBe(200);
    expect((await api(`/units/${unit.id}`, { method: "DELETE" })).status).toBe(204);
    expect((await restore([unit.id])).status).toBe(200);
    const history = await json<{ changes: { what: string }[] }>("/history");
    expect(history.changes.slice(0, 2).map((h) => h.what)).toEqual(["units_restored", "unit_removed"]);
  });
});
