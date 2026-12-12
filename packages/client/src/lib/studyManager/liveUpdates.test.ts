import { beforeEach, describe, expect, it } from "vitest";
import { fakeCoderServer, type FakeCoderServer } from "./fakeCoderServer";
import { CoderApiError } from "../api/httpCoderApi";
import { answerUntil, basic, pick, settle, started, units, where, withDraftStorage, yes } from "./sessionTestKit";

// Live updates (StudyManager.liveUpdate): what the coding screen asks the
// server again when its stream tells of a change (studyRunner/useLiveUpdates.ts).

let server: FakeCoderServer;
const sessionLoads = () => server.calls.filter((c) => c === "getSession").length;

withDraftStorage();

beforeEach(() => {
  server = fakeCoderServer({ items: basic(), units: { loop_1: units(1, 2, 3) } });
});

describe("a live update", () => {
  it("of access or a new version loads the session again, and the coder stays where they were", async () => {
    const m = await started(server);
    await answerUntil(m, "1:q2");
    await m.answer(pick("B"));
    expect(where(m)).toBe("2:q1");
    const before = sessionLoads();
    await m.liveUpdate("access");
    expect(sessionLoads()).toBe(before + 1);
    expect(where(m)).toBe("2:q1");
    await m.liveUpdate("deployed");
    expect(sessionLoads()).toBe(before + 2);
    expect(where(m)).toBe("2:q1");
  });

  it("of new units while coding refreshes what is open, without loading again", async () => {
    const m = await started(server);
    await answerUntil(m, "1:q1");
    const served = server.calls.filter((c) => c.startsWith("getNextUnits")).length;
    server.addUnits("loop_1", units(4));
    await m.liveUpdate("units");
    expect(where(m)).toBe("1:q1");
    expect(server.calls.filter((c) => c.startsWith("getNextUnits")).length).toBe(served);
  });

  it("of new units on the end screen goes on with them", async () => {
    const m = await started(server);
    await answerUntil(m, "finished");
    server.addUnits("loop_1", units(4));
    await m.liveUpdate("units");
    expect(where(m)).toBe("4:q1");
    expect(m.getSnapshot().newUnits).toBe("You have new units");
  });

  it("after reconnecting asks for the session once, without loading it again", async () => {
    const m = await started(server);
    await answerUntil(m, "1:q1");
    const before = sessionLoads();
    await m.liveUpdate("reconnected");
    expect(sessionLoads()).toBe(before + 1);
    expect(where(m)).toBe("1:q1");
  });

  it("on the closed screen checks again, and coding goes on once the study is resumed", async () => {
    server = fakeCoderServer({ items: basic(), units: { loop_1: units(1, 2) } });
    const m = await started(server);
    server.fail("postCoderVariables", new CoderApiError("This study is paused", 409, "study_paused"));
    await m.answer(yes);
    await settle();
    expect(m.getSnapshot().phase).toBe("closed");
    await m.liveUpdate("access");
    expect(m.getSnapshot().phase).not.toBe("closed");
  });

  it("after quitting asks nothing", async () => {
    const m = await started(server);
    await m.quit();
    const before = server.calls.length;
    await m.liveUpdate("access");
    expect(server.calls.length).toBe(before);
  });
});
