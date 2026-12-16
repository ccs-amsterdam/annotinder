import type { CoderProgress } from "@annotinder/contracts";
import { describe, expect, it } from "vitest";
import {
  adminHeaders,
  designFor,
  server,
  restart,
  send,
  coder,
  sentiment,
  sentimentQuestion,
  dbAnnotations,
  redeploy,
  createSet,
  reach,
  sessionItem,
  useServer,
} from "./coderHarness.js";

/** The coder's units (all of them), and their groups as the next units come with them. */
async function unitsAndGroups(c: ReturnType<typeof coder>) {
  const res = await c.call("/loop/loop_1/next?count=10");
  expect(res.status).toBe(200);
  const body = (await res.json()) as { units: { externalId: string }[]; groups?: Record<string, string> };
  return { units: body.units.map((u) => u.externalId).sort(), groups: body.groups };
}

describe("group sets", () => {
  it("give a coder a group at their first unit block: its units, and those of no group", async () => {
    await createSet("p1", ["unit-1"], "arm");
    await createSet("p2", ["unit-2"], "arm");
    await redeploy({}, []);
    const a = coder("a");
    expect((await a.session()).session["groups.arm"]).toBeUndefined();
    const first = await unitsAndGroups(a);
    const group = first.groups!.arm!;
    // unit-3 has no group: every coder gets it
    expect(first.units).toEqual(group === "p1" ? ["unit-1", "unit-3"] : ["unit-2", "unit-3"]);
    expect((await a.session()).session).toMatchObject({ "groups.arm": group });
    // Balanced: the next coder gets the other group; the first keeps theirs
    const b = await unitsAndGroups(coder("b"));
    expect(b.groups).toEqual({ arm: group === "p1" ? "p2" : "p1" });
    expect((await unitsAndGroups(a)).groups).toEqual({ arm: group });
  });

  it("balance each group set, or the combinations of groups", async () => {
    await createSet("fa", ["unit-1"], "frame");
    await createSet("fb", ["unit-2"], "frame");
    await createSet("tx", ["unit-1"], "topic");
    await createSet("ty", ["unit-2"], "topic");
    const study = (await (await server.request("/api/study/1", { headers: adminHeaders })).json()) as { name: string };
    const put = await server.request("/api/study/1", {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ name: study.name, groupBalance: "combinations" }),
    });
    expect(put.status).toBe(200);
    await redeploy({}, []);
    const combinations = new Set<string>();
    for (const name of ["x1", "x2", "x3", "x4"]) {
      const { groups, units } = await unitsAndGroups(coder(name));
      combinations.add(`${groups!.frame}/${groups!.topic}`);
      // A unit is theirs if it matches their group in every group set where it has one
      const matches = (unit: string) =>
        unit === "unit-3" ||
        (unit === "unit-1" && groups!.frame === "fa" && groups!.topic === "tx") ||
        (unit === "unit-2" && groups!.frame === "fb" && groups!.topic === "ty");
      expect(units).toEqual(["unit-1", "unit-2", "unit-3"].filter(matches));
    }
    // Every combination once
    expect([...combinations].sort()).toEqual(["fa/tx", "fa/ty", "fb/tx", "fb/ty"]);
  });
});

describe("Random groups in a unit block", () => {
  const arm = {
    type: "experiment",
    name: "arm",
    variable: { type: "experiment", draw: "random", options: [{ value: "a", weight: 3 }, { value: "b" }] },
  };

  it("draw a condition per unit as it is handed out, stored as an answer that stays", async () => {
    useServer(restart({ random: () => 0.9 }));
    await redeploy({ children: [{ type: "layout", template: "" }, arm, sentimentQuestion] });
    const a = coder("a");
    const unit = (await a.next())!;
    expect(unit.variables.arm).toEqual({ done: true, skip: false, values: [{ value: "b" }] });
    // A drawn value isn't coding: the unit isn't coded yet
    const listed = await server.request("/api/study/1/units", { headers: adminHeaders });
    const { units } = (await listed.json()) as { units: { id: number; coded: boolean }[] };
    expect(units.find((u) => u.id === unit.id)?.coded).toBe(false);
    // Asked again (or after a restart that would draw otherwise): the same value
    useServer(restart({ random: () => 0 }));
    expect((await coder("a", null).next())!.variables.arm?.values).toEqual([{ value: "b" }]);
    // The coder can't answer it; finishing the unit leaves it as it was
    expect(
      (await a.submit(unit.id, { ...sentiment("positive"), arm: { done: true, values: [{ value: "a" }] } })).status,
    ).toBe(400);
    expect((await a.submit(unit.id, sentiment("positive"))).status).toBe(200);
    const stored = (await dbAnnotations()).find((r) => r.unitId === unit.id)!;
    expect(stored.variables.arm?.values).toEqual([{ value: "b" }]);
    // Each unit its own draw
    const next = (await a.next())!;
    expect(next.variables.arm?.values).toEqual([{ value: "a" }]);
  });
});

describe("balanced draws", () => {
  it("break a tie at random", async () => {
    const experiment = {
      type: "experiment",
      name: "arm",
      variable: { type: "experiment", draw: "balanced", options: [{ value: "a" }, { value: "b" }, { value: "c" }] },
    };
    await redeploy({}, [experiment]);
    // random() near 1: the last of the tied values; then only the values with the fewest are candidates
    useServer(restart({ random: () => 0.99 }));
    expect(await reach(coder("x1"), "arm")).toEqual([{ value: "c" }]);
    expect(await reach(coder("x2"), "arm")).toEqual([{ value: "b" }]);
    useServer(restart({ random: () => 0 }));
    expect(await reach(coder("x3"), "arm")).toEqual([{ value: "a" }]);
    expect(await reach(coder("x4"), "arm")).toEqual([{ value: "a" }]);
  });
});

describe("conditions from a URL parameter", () => {
  const study = sessionItem({
    urlParams: [{ name: "arm", values: [{ value: "a" }, { value: "b" }], default: "a" }],
  });
  const experiment = (extra: object) => ({
    type: "experiment",
    name: "condition",
    variable: { type: "experiment", draw: "balanced", param: "arm", ...extra },
  });
  const start = async (device: string, arm: string) => {
    await send(device, "/session", {}, { "x-link-secret": "demo-secret", "x-url-params": `arm=${arm}` });
    return coder(device, null);
  };

  it("are the parameter's value, nothing drawn; they never select units", async () => {
    await redeploy({}, [study, experiment({ options: [{ value: "a" }, { value: "b" }] })]);
    const b = await start("b-coder", "b");
    expect(await reach(b, "condition")).toEqual([{ value: "b" }]);
    expect((await b.batch(10)).map((u) => u.externalId)).toEqual(["unit-1", "unit-2", "unit-3"]);
  });

  it("a link without the parameter starts all the same: the condition is drawn, and the session says which it was", async () => {
    const open = sessionItem({
      urlParams: [{ name: "arm", values: [{ value: "a" }, { value: "b" }] }],
    });
    await redeploy({}, [open, experiment({ options: [{ value: "a" }, { value: "b" }] })]);
    const set = await start("set", "b");
    expect(await reach(set, "condition")).toEqual([{ value: "b" }]);
    const started = await send("drawn", "/session", {}, { "x-link-secret": "demo-secret" });
    expect(started.status, await started.clone().text()).toBe(200);
    expect(await reach(coder("drawn", null), "condition")).toEqual([{ value: "a" }]);
    // A value that isn't a condition is still refused
    const wrong = await send("wrong", "/session", {}, { "x-link-secret": "demo-secret", "x-url-params": "arm=c" });
    expect(wrong.status).toBe(400);
    const res = await server.request("/api/study/1/sessions", { headers: adminHeaders });
    const { sessions } = (await res.json()) as { sessions: CoderProgress[] };
    // The newest session first
    expect(sessions.map((s) => s.conditionSources)).toEqual([{ condition: "drawn" }, { condition: "link" }]);
  });

  it("must be the design's conditions", async () => {
    const deploy = async (items: object[]) => {
      const { who: _who, ...body } = await designFor([
        ...items,
        { type: "unit_loop", id: "loop_1", children: [{ type: "layout", template: "" }, sentimentQuestion] },
      ]);
      void _who;
      const design = await server.request("/api/study/1/design", {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify(body),
      });
      expect(design.status).toBe(201);
      const { id } = (await design.json()) as { id: number };
      const res = await server.request("/api/study/1/deployment", {
        method: "PUT",
        headers: adminHeaders,
        body: JSON.stringify({ designVersionId: id, units: true }),
      });
      return { status: res.status, body: (await res.json()) as { error?: string; warnings?: unknown[] } };
    };
    const designed = await deploy([study, experiment({ options: [{ value: "a" }, { value: "c" }] })]);
    expect(designed.status).toBe(400);
    expect(designed.body.error).toContain("The design has 1 problem");
  });
});
