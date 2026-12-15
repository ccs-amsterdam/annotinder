import { describe, expect, it } from "vitest";
import type { CoderResponse, SetGroupResponse } from "@annotinder/contracts";
import {
  addCoders,
  adminHeaders,
  codersWithDetails,
  coderIds,
  createSet,
  coder,
  redeploy,
  sentiment,
  server,
  setDistribution,
  signedInCoder,
  teamSession,
  unitByExternalId,
} from "./coderHarness.js";

// A team's units as the researchers assign them (shared/coderAssignment.ts,
// contracts assignUnits.ts): per-coder changes to the draft's coder set,
// what switching between assigning and dividing does to it, and a coder's
// own most units. On the seeded demo study (three units).

const request = (method: string, path: string, body?: object) =>
  server.request(`/api/study/1${path}`, {
    method,
    headers: adminHeaders,
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const assign = (changes: { name: string; units: number }[]) =>
  coderIds().then((ids) =>
    request("POST", "/coders/assign", {
      changes: changes.map((c) => ({ coder: ids[c.name] ?? c.name, units: c.units })),
    }),
  );

/** The draft's coder set by coder name: their units' external ids. */
async function draftSets(): Promise<Record<string, string[]>> {
  const groups = (await (await request("GET", "/sets")).json()) as SetGroupResponse[];
  const names = Object.fromEntries(Object.entries(await coderIds()).map(([name, id]) => [id, name]));
  const external = new Map<number, string>();
  for (const e of ["unit-1", "unit-2", "unit-3"]) external.set((await unitByExternalId(e)).id, e);
  const sets = groups.find((g) => g.name === "coder_set")?.sets ?? [];
  return Object.fromEntries(sets.map((s) => [names[s.name]!, s.unitIds.map((id) => external.get(id)!).sort()]));
}

/** A coder codes every unit they get. */
async function codeAll(c: ReturnType<typeof coder>): Promise<string[]> {
  const seen: string[] = [];
  for (let u = await c.next(); u; u = await c.next()) {
    seen.push(u.externalId);
    expect((await c.submit(u.id, sentiment("positive"))).status).toBe(200);
  }
  return seen;
}

describe("assigning units to a team's coders", () => {
  it("adds units with the fewest coders, each unit to one coder by default, all changes or none", async () => {
    await addCoders(["anna", "bob"]);
    // Four units asked for, three there: nothing changes
    expect(
      (
        await assign([
          { name: "anna", units: 2 },
          { name: "bob", units: 2 },
        ])
      ).status,
    ).toBe(409);
    expect(await draftSets()).toEqual({});
    expect(
      (
        await assign([
          { name: "anna", units: 2 },
          { name: "bob", units: 1 },
        ])
      ).status,
    ).toBe(204);
    const sets = await draftSets();
    expect(sets.anna).toHaveLength(2);
    expect(sets.bob).toHaveLength(1);
    expect([...sets.anna!, ...sets.bob!].sort()).toEqual(["unit-1", "unit-2", "unit-3"]);
  });

  it("keeps to the coders per unit", async () => {
    await addCoders(["anna", "bob", "carl"]);
    await setDistribution({ mode: "own", codersPerUnit: 2 });
    expect(
      (
        await assign([
          { name: "anna", units: 3 },
          { name: "bob", units: 3 },
        ])
      ).status,
    ).toBe(204);
    expect(await draftSets()).toEqual({ anna: ["unit-1", "unit-2", "unit-3"], bob: ["unit-1", "unit-2", "unit-3"] });
    expect((await assign([{ name: "carl", units: 1 }])).status).toBe(409);
  });

  it("takes only uncoded units away: what a coder coded stays theirs", async () => {
    await createSet("anna", ["unit-1", "unit-2", "unit-3"], "coder_set");
    await redeploy({}, [teamSession()]);
    const anna = await signedInCoder("anna");
    const unit = (await anna.next())!;
    expect((await anna.submit(unit.id, sentiment("positive"))).status).toBe(200);
    expect((await assign([{ name: "anna", units: -3 }])).status).toBe(409);
    expect((await assign([{ name: "anna", units: -2 }])).status).toBe(204);
    expect(await draftSets()).toEqual({ anna: [unit.externalId] });
  });

  it("only while the draft says the researchers assign units, to coders of the study who sign in", async () => {
    await addCoders(["anna"]);
    expect((await assign([{ name: "nobody12", units: 1 }])).status).toBe(404);
    expect((await assign([{ name: "anna", units: 0 }])).status).toBe(400);
    await setDistribution({ mode: "divided", divide: {} });
    expect((await assign([{ name: "anna", units: 1 }])).status).toBe(409);
  });
});

describe("switching a team between assigning and dividing", () => {
  it("leaves each coder the units they coded, either way", async () => {
    await createSet("anna", ["unit-1", "unit-2"], "coder_set");
    await createSet("bob", ["unit-3"], "coder_set");
    await redeploy({}, [teamSession()]);
    const anna = await signedInCoder("anna");
    const unit = (await anna.next())!;
    expect((await anna.submit(unit.id, sentiment("positive"))).status).toBe(200);
    await setDistribution({ mode: "divided", divide: {} });
    expect(await draftSets()).toEqual({ anna: [unit.externalId] });
    await setDistribution({ mode: "own" });
    expect(await draftSets()).toEqual({ anna: [unit.externalId] });
  });

  it("keeps the sets when only the numbers change", async () => {
    await createSet("anna", ["unit-1", "unit-2"], "coder_set");
    await setDistribution({ mode: "own", codersPerUnit: 2 });
    expect(await draftSets()).toEqual({ anna: ["unit-1", "unit-2"] });
  });
});

describe("test units back to normal units", () => {
  it("keep their coders: each coder who coded one gets it, also past the coders per unit", async () => {
    await createSet("anna", ["unit-2"], "coder_set");
    await createSet("bob", ["unit-3"], "coder_set");
    await createSet("overlap", ["unit-1"], "test_set");
    await redeploy({}, [teamSession()]);
    expect((await codeAll(await signedInCoder("anna"))).sort()).toEqual(["unit-1", "unit-2"]);
    expect((await codeAll(await signedInCoder("bob"))).sort()).toEqual(["unit-1", "unit-3"]);
    expect((await request("PUT", "/sets/test_set", { sets: [] })).status).toBe(200);
    expect(await draftSets()).toEqual({ anna: ["unit-1", "unit-2"], bob: ["unit-1", "unit-3"] });
  });

  it("also when the test set goes; not while units are divided automatically", async () => {
    await createSet("anna", ["unit-2"], "coder_set");
    await createSet("overlap", ["unit-1"], "test_set");
    await redeploy({}, [teamSession()]);
    await codeAll(await signedInCoder("anna"));
    expect((await request("DELETE", "/sets/test_set")).status).toBe(204);
    expect(await draftSets()).toEqual({ anna: ["unit-1", "unit-2"] });
    await createSet("overlap", ["unit-1"], "test_set");
    await setDistribution({ mode: "divided", divide: {} });
    expect((await request("PUT", "/sets/test_set", { sets: [] })).status).toBe(200);
    expect(await draftSets()).toEqual({ anna: ["unit-2"] });
  });
});

describe("a coder's own most units", () => {
  const maxOf = async (name: string) =>
    (await codersWithDetails()).find((c: CoderResponse) => c.name === name)!.maxUnits;

  it("is set and cleared at once, and caps the units divided to them in place of the study's", async () => {
    await addCoders(["anna", "bob"]);
    const ids = await coderIds();
    const res = await request("POST", "/coders/update", { coders: [ids.anna], maxUnits: 1 });
    expect(res.status).toBe(200);
    expect(await maxOf("anna")).toBe(1);
    expect(await maxOf("bob")).toBeNull();
    await redeploy({}, [teamSession({ mode: "divided", divide: { unitsPerCoder: { max: 2 } } })]);
    expect(await codeAll(await signedInCoder("anna"))).toHaveLength(1);
    expect(await codeAll(await signedInCoder("bob"))).toHaveLength(2);
    expect((await request("POST", "/coders/update", { coders: [ids.anna], maxUnits: null })).status).toBe(200);
    expect(await maxOf("anna")).toBeNull();
    expect((await request("POST", "/coders/update", { coders: [ids.anna] })).status).toBe(400);
  });
});
