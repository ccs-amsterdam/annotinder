import { describe, expect, it } from "vitest";
import type { DeploymentStatus } from "@annotinder/contracts";

import { stoppedUnits } from "../shared/resultsExport.js";
import {
  adminHeaders,
  db,
  server,
  coder,
  sentiment,
  sentimentQuestion,
  redeploy,
  createSet,
  crowdSession,
} from "./coderHarness.js";

// "Stop this unit" items (contracts design/stop.ts, runtime/stops.ts).

const agreed = { type: "stop", reason: "agreed", when: [{ question: "sentiment", agree: 2 }] };
const detail = { type: "question", name: "detail", variable: { type: "confirm", question: "More?" } };
const children = [{ type: "layout", template: "" }, sentimentQuestion, agreed, detail];
const finished = (code: string) => ({ ...sentiment(code), detail: { done: true, skip: true } });

const status = async () =>
  (
    (await (
      await server.request("/api/study/1/deployment/status", { headers: adminHeaders })
    ).json()) as DeploymentStatus
  ).sources[0];

describe("stop items", () => {
  it("save the answers above at a stop item and say when the coder skips the rest", async () => {
    await redeploy({ children }, [crowdSession({ codersPerUnit: { min: 3, max: 3 }, batchSize: 1 })]);
    const a = coder("a");
    const unit = (await a.next())!;
    // the questions above it must be answered
    expect((await a.submit(unit.id, {}, "loop_1", 0)).status).toBe(400);
    const first = await a.submit(unit.id, sentiment("positive"), "loop_1", 0);
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({});

    const b = coder("b");
    expect((await b.next())!.id).toBe(unit.id);
    const second = await b.submit(unit.id, sentiment("positive"), "loop_1", 0);
    expect(await second.json()).toEqual({ stop: true });
    expect((await b.submit(unit.id, finished("positive"))).status).toBe(200);

    // a new coder doesn't get the stopped unit; a coder who has it keeps it
    expect((await coder("c").next())!.id).not.toBe(unit.id);
    expect((await a.next())!.id).toBe(unit.id);
    expect((await a.submit(unit.id, finished("positive"))).status).toBe(200);
    expect(await status()).toMatchObject({ completeUnits: 1, stoppedUnits: 1 });
    // the results export lists it with its reason
    expect(await stoppedUnits(db, 1)).toEqual([
      { unitId: unit.id, externalId: unit.externalId, loop: "loop_1", reason: "agreed" },
    ]);
  });

  it("a unit the coder was only handed (its Random groups drawn, no answers) goes once it is stopped", async () => {
    const arm = {
      type: "experiment",
      name: "arm",
      variable: { type: "experiment", draw: "random", options: [{ value: "x" }] },
    };
    await redeploy({ children: [children[0], arm, ...children.slice(1)] });
    const c = coder("c");
    const handed = (await c.next())!;
    for (const name of ["a", "b"]) expect((await coder(name).submit(handed.id, finished("positive"))).status).toBe(200);
    expect((await c.next())!.id).not.toBe(handed.id);
  });

  it("a unit comes back for new coders when a changed answer means its rule no longer holds", async () => {
    await redeploy({ children }, [crowdSession({ codersPerUnit: { min: 3, max: 3 }, batchSize: 1 })]);
    const a = coder("a");
    const b = coder("b");
    const unit = (await a.next())!;
    expect((await b.next())!.id).toBe(unit.id);
    await a.submit(unit.id, finished("positive"));
    await b.submit(unit.id, finished("positive"));
    expect((await coder("c").next())!.id).not.toBe(unit.id);

    await b.submit(unit.id, finished("negative"));
    expect(await status()).toMatchObject({ stoppedUnits: 0 });
    expect((await coder("d").next())!.id).toBe(unit.id);
  });

  it("with scope “all blocks”, a unit stopped in one block goes to no new coder in another", async () => {
    const second = {
      type: "unit_loop",
      id: "loop_2",
      label: "second",
      children: [{ type: "layout", template: "" }, detail],
    };
    const everywhere = { ...agreed, scope: { blocks: "all" } };
    await redeploy({ children: [{ type: "layout", template: "" }, sentimentQuestion, everywhere] }, [
      crowdSession({ codersPerUnit: { min: 3, max: 3 }, batchSize: 1 }),
      second,
    ]);
    const unit = (await coder("a").next("loop_1"))!;
    for (const name of ["a", "b"]) {
      const c = coder(name);
      if (name === "b") expect((await c.next("loop_1"))!.id).toBe(unit.id);
      expect((await c.submit(unit.id, sentiment("positive"), "loop_1")).status).toBe(200);
    }
    const c = coder("c");
    const got: number[] = [];
    for (let next = await c.next("loop_2"); next; next = await c.next("loop_2")) {
      got.push(next.id);
      await c.submit(next.id, { detail: { done: true, skip: true } }, "loop_2");
    }
    expect(got.length).toBeGreaterThan(0);
    expect(got).not.toContain(unit.id);
  });

  it("for me, the coder's own answer skips the unit in their later blocks, for nobody else", async () => {
    const mine = {
      type: "stop",
      reason: "irrelevant",
      when: [{ question: "sentiment", value: "negative", coders: 1 }],
      scope: { for: "me" },
    };
    // The first block (loop_2) has the stop; the main block (loop_1) comes after it
    const first = {
      type: "unit_loop",
      id: "loop_2",
      label: "first",
      children: [{ type: "layout", template: "" }, sentimentQuestion, mine],
    };
    await redeploy({ children: [{ type: "layout", template: "" }, detail] }, [crowdSession(), first]);
    /** The units a coder gets in a block, finishing each; in the first block answering `negative` to unit-2. */
    const unitsIn = async (c: ReturnType<typeof coder>, loop: string, unit2 = "positive") => {
      const got: string[] = [];
      for (let next = await c.next(loop); next; next = await c.next(loop)) {
        got.push(next.externalId);
        const answers =
          loop === "loop_2"
            ? sentiment(next.externalId === "unit-2" ? unit2 : "positive")
            : { detail: { done: true, skip: true } };
        await c.submit(next.id, answers, loop);
      }
      return got;
    };
    const a = coder("a");
    expect(await unitsIn(a, "loop_2", "negative")).toEqual(["unit-1", "unit-2", "unit-3"]);
    expect(await unitsIn(a, "loop_1")).toEqual(["unit-1", "unit-3"]);
    const b = coder("b");
    expect(await unitsIn(b, "loop_2")).toEqual(["unit-1", "unit-2", "unit-3"]);
    expect(await unitsIn(b, "loop_1")).toEqual(["unit-1", "unit-2", "unit-3"]);
    expect(await stoppedUnits(db, 1)).toEqual([]);
  });

  it("with every coder coding every unit, a stopped unit isn't open for a coder who hasn't got it, until it returns", async () => {
    await redeploy({ children }, [crowdSession()]);
    const open = async (name: string) => (await coder(name).session()).progress[0].openUnits;
    const before = await open("c");
    const a = coder("a");
    const b = coder("b");
    const unit = (await a.next())!;
    expect((await b.next())!.id).toBe(unit.id);
    await a.submit(unit.id, finished("positive"));
    await b.submit(unit.id, finished("positive"));
    expect(await open("c")).toBe(before! - 1);
    await b.submit(unit.id, finished("negative"));
    expect(await open("c")).toBe(before);
  });

  it("test units never stop", async () => {
    await createSet("overlap", ["unit-3"], "test_set");
    await redeploy({ children, units: { overlap: "before" } }, [crowdSession({ codersPerUnit: { min: 3, max: 3 } })]);
    for (const name of ["a", "b"]) {
      const c = coder(name);
      const unit = (await c.next())!;
      expect(unit.externalId).toBe("unit-3");
      expect(unit.ignoresStops).toBe(true);
      expect(await (await c.submit(unit.id, sentiment("positive"), "loop_1", 0)).json()).toEqual({});
    }
  });
});
