import { beforeEach, describe, expect, it } from "vitest";
import { fakeCoderServer, type FakeCoderServer } from "./fakeCoderServer";
import {
  answerUntil,
  confirm,
  loop,
  pick,
  pickQ,
  settle,
  started,
  units,
  withDraftStorage,
  where,
  yes,
} from "./sessionTestKit";
import type { StudyManager } from "./StudyManager";

// "Show unanswered" (docs/client.md §2): units given to the coder in a loop
// they already left are shown as unanswered; the mode goes from one to the
// next; reaching the end with some left asks before finishing.

withDraftStorage();

/** An intro, loop 1 (units 1-2), loop 2 (units 11-12) and an outro. */
const twoLoops = () => [
  confirm("intro"),
  loop("First", [pickQ("q1")], "loop_1"),
  loop("Second", [pickQ("q2")], "loop_2"),
  confirm("outro"),
];

let server: FakeCoderServer;

/** A coder in loop 2 (on unit 12) who got unit 3 in loop 1 meanwhile. */
async function withNewUnitBehind(): Promise<StudyManager> {
  const m = await started(server);
  await answerUntil(m, "11:q2");
  server.addUnits("loop_1", units(3));
  await m.answer(pick("A"));
  await settle();
  return m;
}

describe("unanswered units", () => {
  beforeEach(() => {
    server = fakeCoderServer({ items: twoLoops(), units: { loop_1: units(1, 2), loop_2: units(11, 12) } });
  });

  it("units given in a loop the coder left are unanswered; the coder stays where they are", async () => {
    const m = await withNewUnitBehind();
    expect(where(m)).toBe("12:q2");
    expect(m.getSnapshot().unanswered).toEqual({
      count: 1,
      places: [{ phaseIndex: 1, label: "First", kind: "units", count: 1 }],
    });
  });

  it("shows them one by one, then goes back to where the coder was", async () => {
    const m = await withNewUnitBehind();
    await m.showUnanswered();
    expect(where(m)).toBe("3:q1");
    expect(m.getSnapshot().showingUnanswered).toBe(true);
    await m.answer(pick("B"));
    expect(where(m)).toBe("12:q2");
    expect(m.getSnapshot().showingUnanswered).toBe(false);
    expect(m.getSnapshot().unanswered.count).toBe(0);
  });

  it("navigating by hand ends the mode", async () => {
    const m = await withNewUnitBehind();
    await m.showUnanswered();
    await m.goBack();
    expect(m.getSnapshot().showingUnanswered).toBe(false);
  });

  it("reaching the end with units left asks first; finishing anyway ends the session", async () => {
    const m = await withNewUnitBehind();
    await answerUntil(m, "q:outro");
    await m.answer(yes);
    expect(where(m)).toBe("unanswered");
    expect(server.ended).toBeNull();
    expect(m.getSnapshot().navigation.canGoBack).toBe(true);
    await m.finishAnyway();
    expect(where(m)).toBe("finished");
    expect(server.ended?.outcome).toBe("complete");
  });

  it("from the end, showing the unanswered units and answering them finishes", async () => {
    const m = await withNewUnitBehind();
    await answerUntil(m, "q:outro");
    await m.answer(yes);
    await m.showUnanswered();
    expect(where(m)).toBe("3:q1");
    await m.answer(pick("A"));
    expect(where(m)).toBe("finished");
  });

  it("reaching the end with nothing left finishes at once", async () => {
    const m = await started(server);
    await answerUntil(m, "q:outro");
    expect(m.getSnapshot().unanswered.count).toBe(0);
    await m.answer(yes);
    expect(where(m)).toBe("finished");
  });
});
