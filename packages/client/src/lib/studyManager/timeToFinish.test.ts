import { describe, expect, it } from "vitest";
import type { SessionResponse } from "@annotinder/contracts";
import { CoderApiError } from "../api/httpCoderApi";
import { fakeCoderServer, type FakeCoderServer } from "./fakeCoderServer";
import { basic, settle, started, units, withDraftStorage, yes } from "./sessionTestKit";

// The study's time to finish: a new coder is told their deadline; after it
// the study is closed for them ("time's up").

withDraftStorage();

/** A fake server whose session has these fields too. */
function serverWith(fields: Partial<SessionResponse>): FakeCoderServer {
  const server = fakeCoderServer({ items: basic(), units: { loop_1: units(1, 2) } });
  const load = server.getSession.bind(server);
  server.getSession = async () => ({ ...(await load()), ...fields });
  return server;
}

describe("the time to finish", () => {
  it("is told to a new coder, until dismissed", async () => {
    const deadline = new Date(Date.now() + 3 * 24 * 60 * 60_000);
    const m = await started(serverWith({ deadline }));
    expect(m.getSnapshot()).toMatchObject({ deadline, deadlineNotice: true });
    m.dismissDeadline();
    expect(m.getSnapshot()).toMatchObject({ deadline, deadlineNotice: false });
  });

  it("over: the closed screen, from the session or a refused request", async () => {
    const closed = await started(serverWith({ access: "timed_out" }));
    expect(closed.getSnapshot()).toMatchObject({ phase: "closed", closed: { access: "timed_out" } });

    const server = fakeCoderServer({ items: basic(), units: { loop_1: units(1, 2) } });
    const m = await started(server);
    server.fail("postCoderVariables", new CoderApiError("The time to finish this study is over", 403, "time_up"));
    await m.answer(yes);
    await settle();
    expect(m.getSnapshot()).toMatchObject({ phase: "closed", closed: { access: "timed_out" } });
    // The researchers gave more time: coding goes on
    await m.liveUpdate("access");
    expect(m.getSnapshot().phase).not.toBe("closed");
  });
});
