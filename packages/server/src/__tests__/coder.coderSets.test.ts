import { describe, expect, it } from "vitest";
import type { CoderSet } from "@annotinder/contracts";
import {
  adminHeaders,
  server,
  sentiment,
  unitByExternalId,
  redeploy,
  deployDrafts,
  createSet,
  addCoders,
  coderId,
  expert,
  listOf,
  codersInvite,
} from "./coderHarness.js";

// Named sets of coder_set, given to coders live (docs/plans/coders-and-distribution.md §4.5).

/** Replaces the draft's coder_set with these sets (by the units' external ids). */
async function putCoderSets(sets: Record<string, string[]>): Promise<void> {
  const body = {
    sets: await Promise.all(
      Object.entries(sets).map(async ([name, ids]) => ({
        name,
        unitIds: await Promise.all(ids.map(async (e) => (await unitByExternalId(e)).id)),
      })),
    ),
  };
  const res = await server.request("/api/study/1/sets/coder_set", {
    method: "PUT",
    headers: adminHeaders,
    body: JSON.stringify(body),
  });
  expect(res.status, await res.clone().text()).toBe(200);
}

async function coderSets(): Promise<CoderSet[]> {
  return (await (await server.request("/api/study/1/coder-sets", { headers: adminHeaders })).json()) as CoderSet[];
}

async function assign(name: string, coder: string | null): Promise<Response> {
  return server.request(`/api/study/1/coder-sets/${name}`, {
    method: "PUT",
    headers: adminHeaders,
    body: JSON.stringify({ coder }),
  });
}

/** The units a coder gets, finishing at most `n` of them. */
async function code(c: Awaited<ReturnType<typeof expert>>, n = Infinity): Promise<string[]> {
  const seen: string[] = [];
  while (seen.length < n) {
    const u = await c.next("loop_1");
    if (!u) break;
    seen.push(u.externalId);
    await c.submit(u.id, sentiment("positive"));
  }
  return seen;
}

describe("coder sets", () => {
  const coders = codersInvite();

  it("a set named after a coder is theirs; another set given live comes after it", async () => {
    await addCoders([
      { name: "anna", email: "anna@example.org" },
      { name: "bob", email: "bob@example.org" },
    ]);
    await putCoderSets({ anna: ["unit-1"], set02: ["unit-3", "unit-2"] });
    await redeploy({}, [coders]);
    const anna = await coderId("anna");
    expect(await coderSets()).toEqual([
      { name: "anna", units: 1, draftUnits: 1, coder: anna, started: false, done: 0 },
      { name: "set02", units: 2, draftUnits: 2, coder: null, started: false, done: 0 },
    ]);
    // bob has no set: he can't start
    expect((await (await expert("bob")).call("/session")).status).not.toBe(200);

    // Given without a deploy: the coder gets it right away
    const res = await assign("set02", anna);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ name: "set02", coder: anna });
    expect(await code(await expert("anna"))).toEqual(["unit-1", "unit-2", "unit-3"]);
    expect(await coderSets()).toMatchObject([
      { name: "anna", started: true, done: 1 },
      { name: "set02", started: true, done: 2 },
    ]);
    const listed = (await listOf("coders")) as { coder: string; sets: string[]; assigned: number }[];
    expect(listed.find((c) => c.coder === anna)).toMatchObject({ sets: ["anna", "set02"], assigned: 3 });
  });

  it("a started set stays its coder's; one not started moves to another coder", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await createSet("bob", ["unit-2"], "coder_set");
    await redeploy({}, [coders]);
    expect(await code(await expert("anna"), 1)).toEqual(["unit-1"]);
    const refused = await assign("anna", await coderId("bob"));
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ code: "set_started" });

    // Not an expert coder of the study; not a set
    const unknown = await assign("bob", "nobody");
    expect(unknown.status).toBe(400);
    expect(await unknown.json()).toMatchObject({ code: "unknown_coders" });
    expect((await assign("nothing", null)).status).toBe(404);

    expect((await assign("bob", await coderId("anna"))).status).toBe(200);
    expect(await code(await expert("anna"))).toEqual(["unit-2"]);
  });

  it("the units a coder hasn't got yet split into a new set without a coder", async () => {
    await createSet("anna", ["unit-1", "unit-2", "unit-3"], "coder_set");
    await addCoders([{ name: "bob", email: "bob@example.org" }]);
    await redeploy({}, [coders]);
    const split = () => server.request("/api/study/1/coder-sets/anna/split", { method: "POST", headers: adminHeaders });
    // Not started: give the whole set instead
    expect((await split()).status).toBe(409);
    expect(await code(await expert("anna"), 1)).toEqual(["unit-1"]);
    const res = await split();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      name: "anna-2",
      units: 2,
      draftUnits: 2,
      coder: null,
      started: false,
      done: 0,
    });
    expect((await assign("anna-2", await coderId("bob"))).status).toBe(200);
    expect(await code(await expert("bob"))).toEqual(["unit-2", "unit-3"]);
    // anna keeps the unit she got; the draft matches what is deployed
    expect(await code(await expert("anna"))).toEqual([]);
    await deployDrafts();
    expect(await coderSets()).toMatchObject([
      { name: "anna", units: 1, draftUnits: 1 },
      { name: "anna-2", units: 2, draftUnits: 2 },
    ]);
  });

  it("deleting a coder leaves their sets without a coder", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await redeploy({}, [coders]);
    const res = await server.request("/api/study/1/coders/delete", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ coders: [await coderId("anna")] }),
    });
    expect(res.status, await res.clone().text()).toBe(200);
    expect(await coderSets()).toMatchObject([{ name: "anna", coder: null, units: 1 }]);
  });
});
