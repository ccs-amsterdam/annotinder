import type { InLoopItem } from "@annotinder/contracts";
import { beforeEach, describe, expect, it } from "vitest";
import { fakeCoderServer, type FakeCoderServer } from "./fakeCoderServer";
import { confirm, loop, pick, pickQ, started, units, where, withDraftStorage, yes } from "./sessionTestKit";

// "Stop this unit" items while coding (stops.ts): the coder skips the rest
// of a unit when its rules hold.

let server: FakeCoderServer;

withDraftStorage();

const stop = (when: object[]) => ({ type: "stop", reason: "done", when }) as unknown as InLoopItem;
const design = (rule: object) => [
  confirm("intro"),
  loop("Coding", [pickQ("relevant", ["yes", "no"]), stop([rule]), pickQ("tone"), pickQ("topic")]),
  confirm("outro"),
];
const posts = () => server.calls.filter((c) => c.startsWith("postUnitVariables"));

describe("stop items", () => {
  describe("counting other coders' answers", () => {
    beforeEach(() => {
      server = fakeCoderServer({
        items: design({ question: "relevant", agree: 2 }),
        units: { loop_1: [...units(1, 2), { id: 3, ignoresStops: true }] },
        stopped: ["loop_1/1"],
      });
    });

    it("saves the answers above at the stop, and skips the rest when the server says the unit stops", async () => {
      const m = await started(server);
      await m.answer(yes);
      await m.answer(pick("yes"));
      // unit 1 stops: on to unit 2, the rest of unit 1 saved as skipped
      expect(where(m)).toBe("2:relevant");
      expect(server.answers.get("loop_1/1")).toMatchObject({
        relevant: { done: true, values: [{ value: "yes" }] },
        tone: { done: true, skip: true },
        topic: { done: true, skip: true },
      });
      await m.answer(pick("yes"));
      // unit 2 doesn't stop
      expect(where(m)).toBe("2:tone");
      expect(posts()).toEqual([
        "postUnitVariables:loop_1/1@stop0",
        "postUnitVariables:loop_1/1",
        "postUnitVariables:loop_1/2@stop0",
      ]);
    });

    it("a test unit never stops: no save point", async () => {
      const m = await started(server);
      await m.answer(yes);
      for (const answer of ["yes", "yes", "A", "A"]) await m.answer(pick(answer));
      expect(where(m)).toBe("3:relevant");
      await m.answer(pick("yes"));
      expect(where(m)).toBe("3:tone");
      expect(posts().filter((c) => c.includes("loop_1/3"))).toEqual([]);
    });
  });

  it("a rule on the coder's own answer is checked in the browser, without a save point", async () => {
    server = fakeCoderServer({
      items: design({ question: "relevant", value: "no", coders: 1 }),
      units: { loop_1: units(1, 2) },
    });
    const m = await started(server);
    await m.answer(yes);
    await m.answer(pick("no"));
    expect(where(m)).toBe("2:relevant");
    await m.answer(pick("yes"));
    expect(where(m)).toBe("2:tone");
    expect(posts()).toEqual(["postUnitVariables:loop_1/1"]);
  });
});
