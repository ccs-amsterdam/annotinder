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
    expect(await read(`${made.id}/distribution`)).toEqual({ draft: { mode: "own" }, deployed: null });
    expect(await read(`${made.id}/deployment`)).toBeNull();
    expect((await read(`${made.id}/coders`)).coders).toEqual([]);
  });

  it("copies the design or the units, never the coders' own sets", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await createSet("x", ["unit-2"], "condition_set");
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
    expect(columns.map((c) => c.name)).toEqual(["condition_set"]);
    expect((await copy({ name: "Nothing", kind: "crowd", design: false, units: false })).status).toBe(400);
  });
});
