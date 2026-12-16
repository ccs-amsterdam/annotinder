import { beforeEach, describe, expect, it } from "vitest";
import { unitFilterParam, type SetGroupResponse, type UnitFilter } from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { createApp } from "../app.js";
import { emptyDb } from "./testDb.js";

// The Units page as the set editor (docs/architecture.md §6.4):
// the filter on the units' columns, dividing units over a column's sets
// (shared/divideUnits.ts), and importing a team's assignments.

let db: Db;
let app: ReturnType<typeof createApp>;
const headers = { "content-type": "application/json", "x-dev-role": "ADMIN" };

beforeEach(async () => {
  db = await emptyDb();
  app = createApp(db, { devMode: true });
});

const call = (method: string, path: string, body?: unknown) =>
  app.request(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
const json = async <T>(res: Response): Promise<T> => {
  expect(res.ok, await res.clone().text()).toBe(true);
  return (await res.json()) as T;
};

const DATA = [
  { topic: "sport", year: 2001, text: "Goal!" },
  { topic: "sport", year: 1999, text: "A vote on the stadium" },
  { topic: "politics", year: 2010, text: "The VOTE" },
  { topic: "politics", year: 2005, text: "Debate" },
  { topic: "sport", year: 2003, text: "Match" },
  { topic: "", year: 2020, text: "Other" },
];

/** A study of this kind with the units u0 .. u5; returns its id and the units' ids by external id. */
async function study(kind: "team" | "crowd") {
  const { id } = await json<{ id: number }>(await call("POST", "/study", { kind, name: "Divided" }));
  const units = DATA.map((data, i) => ({ externalId: `u${i}`, data }));
  const made = await json<{ id: number; externalId: string }[]>(await call("POST", `/study/${id}/units`, { units }));
  return { id, unit: Object.fromEntries(made.map((u) => [u.externalId, u.id])) };
}

async function sets(studyId: number, column: string): Promise<SetGroupResponse["sets"]> {
  const groups = await json<SetGroupResponse[]>(await call("GET", `/study/${studyId}/sets`));
  return groups.find((g) => g.name === column)?.sets ?? [];
}

async function filtered(studyId: number, filter: UnitFilter, extra = ""): Promise<string[]> {
  const query = `filter=${encodeURIComponent(unitFilterParam(filter))}${extra}`;
  const page = await json<{ units: { externalId: string }[] }>(
    await call("GET", `/study/${studyId}/units/page?${query}`),
  );
  return page.units.map((u) => u.externalId);
}

describe("the units filter", () => {
  it("finds units by a value, a text in it (ignoring case), a range of numbers, or no value", async () => {
    const { id } = await study("crowd");
    expect(await filtered(id, [{ field: "topic", op: "equals", value: "sport" }])).toEqual(["u0", "u1", "u4"]);
    expect(await filtered(id, [{ field: "text", op: "contains", value: "vote" }])).toEqual(["u1", "u2"]);
    expect(await filtered(id, [{ field: "year", op: "range", min: 2001, max: 2005 }])).toEqual(["u0", "u3", "u4"]);
    expect(await filtered(id, [{ field: "topic", op: "equals", value: "" }])).toEqual(["u5"]);
    // Every condition must hold; numbers also equal as text
    const both: UnitFilter = [
      { field: "topic", op: "equals", value: "sport" },
      { field: "year", op: "range", max: 2001 },
    ];
    expect(await filtered(id, both)).toEqual(["u0", "u1"]);
    expect(await filtered(id, [{ field: "year", op: "equals", value: "2010" }])).toEqual(["u2"]);
    // A text column has no numbers in a range
    expect(await filtered(id, [{ field: "text", op: "range", min: 0 }])).toEqual([]);
    expect((await call("GET", `/study/${id}/units/page?filter=nope`)).status).toBe(400);
  });

  it("filters a set's units, in the set's order", async () => {
    const { id, unit } = await study("crowd");
    const order = [unit.u4!, unit.u2!, unit.u0!];
    await json(
      await call("PUT", `/study/${id}/sets/part_set`, { sets: [{ name: "a", unitIds: order, ordered: true }] }),
    );
    expect(await filtered(id, [{ field: "topic", op: "equals", value: "sport" }], "&column=part_set&set=a")).toEqual([
      "u4",
      "u0",
    ]);
  });
});

describe("dividing units over a column's sets", () => {
  const divide = (studyId: number, group: string, body: object) =>
    call("POST", `/study/${studyId}/sets/${group}/divide`, body);

  it("splits into parts with the same mix of a stratified column, ordered by a column", async () => {
    const { id, unit } = await study("crowd");
    const res = await divide(id, "part_set", {
      units: { from: "filter", filter: [{ field: "topic", op: "contains", value: "o" }] },
      sets: ["pre", "post"],
      stratifyBy: ["topic"],
      orderBy: ["year"],
    });
    expect(await json(res)).toEqual({ units: 5 });
    const parts = await sets(id, "part_set");
    expect(parts.map((p) => [p.name, p.unitIds.length, p.ordered])).toEqual([
      ["post", 2, true],
      ["pre", 3, true],
    ]);
    const topic = new Map(Object.entries(unit).map(([ext, uid]) => [uid, DATA[Number(ext.slice(1))]!]));
    for (const part of parts) {
      expect(part.unitIds.filter((u) => topic.get(u)!.topic === "politics")).toHaveLength(1);
      const years = part.unitIds.map((u) => topic.get(u)!.year);
      expect(years).toEqual([...years].sort((a, b) => a - b));
    }
  });

  it("moves only the units chosen; a set they leave empty goes", async () => {
    const { id, unit } = await study("crowd");
    await json(
      await call("PUT", `/study/${id}/sets/part_set`, {
        sets: [
          { name: "old", unitIds: [unit.u0, unit.u1] },
          { name: "keep", unitIds: [unit.u2] },
        ],
      }),
    );
    await json(await divide(id, "part_set", { units: { from: "ids", ids: [unit.u0, unit.u1] }, sets: ["new"] }));
    expect(await sets(id, "part_set")).toEqual([
      { name: "keep", unitIds: [unit.u2], ordered: false },
      { name: "new", unitIds: expect.arrayContaining([unit.u0, unit.u1]), ordered: false },
    ]);
    expect((await divide(id, "part_set", { units: { from: "ids", ids: [999999] }, sets: ["x"] })).status).toBe(400);
    expect((await divide(id, "part_set", { units: { from: "all" }, sets: ["x"], orderBy: ["nope"] })).status).toBe(400);
  });

  it("makes a crowd's groups without the test units", async () => {
    const { id, unit } = await study("crowd");
    await json(await call("PUT", `/study/${id}/sets/test_set`, { sets: [{ name: "overlap", unitIds: [unit.u5] }] }));
    await json(await divide(id, "mood", { units: { from: "all" }, sets: ["a", "b"], perUnit: 2 }));
    const groups = await sets(id, "mood");
    expect(groups.map((g) => g.unitIds.length)).toEqual([5, 5]);
    expect(groups.flatMap((g) => g.unitIds)).not.toContain(unit.u5);
  });

  it("distributes units over a team's coders, never past the coders per unit, the sets ordered by a column", async () => {
    const { id, unit } = await study("team");
    const added = await json<{ coders: { coder: string }[] }>(
      await call("POST", `/study/${id}/coders`, { coders: [{ email: "anna@uni.nl" }, { email: "bob@uni.nl" }] }),
    );
    const [anna, bob] = added.coders.map((c) => c.coder);
    await json(await call("PUT", `/study/${id}/distribution`, { distribution: { mode: "own", codersPerUnit: 1 } }));
    const body = { units: { from: "all" }, sets: [anna, bob], stratifyBy: ["topic"], orderBy: ["year"] };
    expect(await json(await divide(id, "coder_set", body))).toEqual({ units: 6 });
    const coderSets = await sets(id, "coder_set");
    expect(coderSets.map((s) => [s.unitIds.length, s.ordered])).toEqual([
      [3, true],
      [3, true],
    ]);
    const sport = [unit.u0, unit.u1, unit.u4];
    for (const s of coderSets) expect(s.unitIds.filter((u) => sport.includes(u)).length).toBeGreaterThanOrEqual(1);
    // Every unit has its one coder: nothing more to give
    expect(await json(await divide(id, "coder_set", body))).toEqual({ units: 0 });
    expect((await divide(id, "coder_set", { ...body, sets: ["nobody"] })).status).toBe(404);
    await json(await call("PUT", `/study/${id}/distribution`, { distribution: { mode: "divided", divide: {} } }));
    expect((await divide(id, "coder_set", body)).status).toBe(409);
  });
});

describe("importing a team's assignments", () => {
  it("replaces the coder set from rows of unit id, email address and order", async () => {
    const { id, unit } = await study("team");
    const added = await json<{ coders: { coder: string }[] }>(
      await call("POST", `/study/${id}/coders`, { coders: [{ email: "anna@uni.nl" }, { email: "bob@uni.nl" }] }),
    );
    const [anna, bob] = added.coders.map((c) => c.coder);
    const rows = [
      { id: "u2", email: "Anna@uni.nl", order: 2 },
      { id: "u0", email: "anna@uni.nl", order: 1 },
      { id: "u1", email: "bob@uni.nl" },
    ];
    const res = await call("POST", `/study/${id}/coders/assignments`, { rows });
    expect(res.status, await res.clone().text()).toBe(204);
    expect(await sets(id, "coder_set")).toEqual(
      [
        { name: anna, unitIds: [unit.u0, unit.u2], ordered: true },
        { name: bob, unitIds: [unit.u1], ordered: false },
      ].sort((a, b) => a.name!.localeCompare(b.name!)),
    );
    const unknown = await call("POST", `/study/${id}/coders/assignments`, {
      rows: [{ id: "u0", email: "carl@uni.nl" }],
    });
    expect(unknown.status).toBe(400);
    expect(await unknown.json()).toMatchObject({ code: "unknown_coders", coders: ["carl@uni.nl"] });
    const noUnit = await call("POST", `/study/${id}/coders/assignments`, { rows: [{ id: "u9", email: "bob@uni.nl" }] });
    expect(noUnit.status).toBe(400);
    const someOrder = [
      { id: "u0", email: "bob@uni.nl", order: 1 },
      { id: "u1", email: "bob@uni.nl" },
    ];
    expect((await call("POST", `/study/${id}/coders/assignments`, { rows: someOrder })).status).toBe(400);
  });

  it("is refused while units are divided automatically", async () => {
    const { id } = await study("team");
    await json(await call("POST", `/study/${id}/coders`, { coders: [{ email: "anna@uni.nl" }] }));
    await json(await call("PUT", `/study/${id}/distribution`, { distribution: { mode: "divided", divide: {} } }));
    const res = await call("POST", `/study/${id}/coders/assignments`, { rows: [{ id: "u0", email: "anna@uni.nl" }] });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "not_assigning" });
  });
});
