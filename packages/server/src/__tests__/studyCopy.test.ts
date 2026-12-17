import { describe, expect, it } from "vitest";
import { adminHeaders, createSet, server } from "./coderHarness.js";

// Copying a study (POST /study/:studyId/copy): a new study with the
// latest design and/or the draft units, a team or a crowd of its own.

const copy = (body: object) =>
  server.request("/api/study/1/copy", { method: "POST", headers: adminHeaders, body: JSON.stringify(body) });
const read = async (path: string) =>
  (await (await server.request(`/api/study/${path}`, { headers: adminHeaders })).json()) as Record<string, unknown>;
const units = async (id: number) => ((await read(`${id}/units`)).units as unknown[]).length;
const latestItems = async (id: number) => {
  const { versions } = (await read(`${id}/design`)) as unknown as { versions: { id: number }[] };
  return (await read(`${id}/design/${versions.at(-1)!.id}`)).items;
};

describe("copying a study", () => {
  it("makes a new study with the design and the units, as a team or a crowd of its own, not deployed", async () => {
    const res = await copy({ name: "Copy", kind: "team", design: true, units: true });
    expect(res.status, await res.clone().text()).toBe(201);
    const made = (await res.json()) as { id: number; kind: string; name: string };
    expect(made).toMatchObject({ name: "Copy", kind: "team" });
    expect(await latestItems(made.id)).toEqual(await latestItems(1));
    expect(await units(made.id)).toBe(await units(1));
    expect(await read(`${made.id}/distribution`)).toEqual({ draft: { mode: "own" }, deployed: null, setUp: false });
    expect(await read(`${made.id}/deployment`)).toBeNull();
    expect((await read(`${made.id}/coders`)).coders).toEqual([]);
  });

  it("copies the design or the units, never the coders' own sets", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await createSet("x", ["unit-2"], "part_set");
    const designOnly = (await (await copy({ name: "Design", kind: "crowd", design: true, units: false })).json()) as {
      id: number;
    };
    expect(await units(designOnly.id)).toBe(0);
    const unitsOnly = (await (await copy({ name: "Units", kind: "crowd", design: false, units: true })).json()) as {
      id: number;
    };
    expect(await units(unitsOnly.id)).toBe(await units(1));
    expect(await latestItems(unitsOnly.id)).toEqual([]);
    const columns = (await read(`${unitsOnly.id}/sets`)) as unknown as { name: string }[];
    expect(columns.map((c) => c.name)).toEqual(["part_set"]);
    expect((await copy({ name: "Nothing", kind: "crowd", design: false, units: false })).status).toBe(400);
  });

  it("copies a crowd's group sets into a crowd, not into a team", async () => {
    const send = (method: string, path: string, body: object) =>
      server.request(`/api/${path}`, { method, headers: adminHeaders, body: JSON.stringify(body) });
    const crowd = (await (await send("POST", "study", { name: "Crowd", kind: "crowd" })).json()) as { id: number };
    expect(
      (await send("POST", `study/${crowd.id}/units`, { units: [{ externalId: "u1", data: { n: 1 } }] })).status,
    ).toBe(201);
    const [unit] = (await read(`${crowd.id}/units`)).units as { id: number }[];
    const framing = { sets: [{ name: "a", unitIds: [unit!.id] }] };
    expect((await send("PUT", `study/${crowd.id}/sets/framing`, framing)).status).toBe(200);
    const copiedSets = async (kind: string) => {
      const res = await send("POST", `study/${crowd.id}/copy`, { name: `As ${kind}`, kind, design: true, units: true });
      expect(res.status, await res.clone().text()).toBe(201);
      const { id } = (await res.json()) as { id: number };
      return ((await read(`${id}/sets`)) as unknown as { name: string }[]).map((c) => c.name);
    };
    expect(await copiedSets("crowd")).toEqual(["framing"]);
    expect(await copiedSets("team")).toEqual([]);
  });
});
