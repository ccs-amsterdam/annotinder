import type { CoderProgress } from "@annotinder/contracts";
import { describe, expect, it } from "vitest";
import {
  adminHeaders,
  designFor,
  server,
  restart,
  send,
  coder,
  sentimentQuestion,
  redeploy,
  createSet,
  reach,
  sessionItem,
  useServer,
} from "./coderHarness.js";

/** Groups that each get the units of the condition set of their name. */
const linked = (...sets: string[]) => sets.map((s) => ({ value: s, units: s }));

describe("Random groups that get units", () => {
  const part = {
    type: "experiment",
    name: "part",
    variable: { type: "experiment", draw: "balanced", options: linked("p1", "p2") },
  };

  it("are drawn when reached, or when a loop after them needs them", async () => {
    await createSet("p1", ["unit-1"], "condition_set");
    await createSet("p2", ["unit-2", "unit-3"], "condition_set");
    await redeploy({}, [part]);
    const a = coder("a");
    expect(await reach(a, "part")).toEqual([{ value: "p1" }]);
    expect((await a.session()).session).toMatchObject({ part: "p1" });
    expect((await a.next())!.externalId).toBe("unit-1");
    // b never reached it (e.g. it was hidden): assigned when the loop needs it
    const b = coder("b");
    expect((await b.next())!.externalId).toBe("unit-2");
    expect((await b.session()).variables.part).toMatchObject({ values: [{ value: "p2" }] });
  });

  it("don't select the units of loops before them", async () => {
    await createSet("p1", ["unit-1"], "condition_set");
    await createSet("p2", ["unit-2", "unit-3"], "condition_set");
    const loopBefore = {
      type: "unit_loop",
      id: "loop_1",
      label: "before",
      units: {},
      children: [
        { type: "layout", template: "" },
        { type: "question", name: "other", variable: { type: "confirm", question: "?" } },
      ],
    };
    await redeploy({}, [loopBefore, part]);
    const a = coder("a");
    const first = (await a.batch(10, "loop_1")).map((u) => u.externalId);
    expect(first.length).toBeGreaterThan(1);
    expect((await a.batch(10, "loop_2")).map((u) => u.externalId)).toEqual(["unit-1"]);
  });
});

describe("crossed Random groups", () => {
  it("give a coder the units of each of their groups' condition sets, and those in none", async () => {
    await createSet("fa", ["unit-1"], "condition_set");
    await createSet("fb", ["unit-2"], "condition_set");
    await createSet("tx", ["unit-1"], "condition_set");
    await createSet("ty", ["unit-2"], "condition_set");
    const groups = (name: string, ...sets: string[]) => ({
      type: "experiment",
      name,
      variable: { type: "experiment", draw: "balanced", options: linked(...sets) },
    });
    await redeploy({}, [groups("frame", "fa", "fb"), groups("topic", "tx", "ty")]);
    const units: Record<string, string[]> = { fa: ["unit-1"], fb: ["unit-2"], tx: ["unit-1"], ty: ["unit-2"] };
    const drawn: string[] = [];
    for (const name of ["x1", "x2", "x3", "x4"]) {
      const c = coder(name);
      const frame = (await reach(c, "frame"))[0]!.value as string;
      const topic = (await reach(c, "topic"))[0]!.value as string;
      drawn.push(frame, topic);
      const got = (await c.batch(10)).map((u) => u.externalId).sort();
      // unit-3 is in no condition set: every coder gets it
      expect(got).toEqual([...new Set([...units[frame]!, ...units[topic]!, "unit-3"])].sort());
    }
    // Each drawn balanced, on its own: every group twice
    expect(drawn.sort()).toEqual(["fa", "fa", "fb", "fb", "tx", "tx", "ty", "ty"]);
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
    join: { signIn: false },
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

  it("are the parameter's value, nothing drawn; with units, the condition's units", async () => {
    await createSet("a", ["unit-1"], "condition_set");
    await createSet("b", ["unit-2", "unit-3"], "condition_set");
    await redeploy({}, [study, experiment({ options: linked("a", "b") })]);
    const b = await start("b-coder", "b");
    expect(await reach(b, "condition")).toEqual([{ value: "b" }]);
    expect((await b.batch(10)).map((u) => u.externalId)).toEqual(["unit-2", "unit-3"]);
    // Reached by a loop first: the same
    const a = await start("a-coder", "a");
    expect((await a.batch(10)).map((u) => u.externalId)).toEqual(["unit-1"]);
    expect((await a.session()).variables.condition).toMatchObject({ values: [{ value: "a" }] });
  });

  it("a link without the parameter starts all the same: the condition is drawn, and the session says which it was", async () => {
    const open = sessionItem({
      join: { signIn: false },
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

  it("must be the design's conditions; a condition set they get the units of must have units", async () => {
    const deploy = async (items: object[]) => {
      const { join: _join, ...body } = await designFor([
        ...items,
        { type: "unit_loop", id: "loop_1", children: [{ type: "layout", template: "" }, sentimentQuestion] },
      ]);
      void _join;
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
    // condition_set lacks b, one of the groups' sets: its coders get no units
    await createSet("a", ["unit-1"], "condition_set");
    const deployed = await deploy([study, experiment({ options: linked("a", "b") })]);
    expect(deployed.status).toBe(200);
    expect(JSON.stringify(deployed.body.warnings)).toContain("conditions_without_units");
  });
});
