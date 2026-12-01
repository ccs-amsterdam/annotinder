import { describe, expect, it, vi } from "vitest";
import { createServer } from "../app.js";
import { adminHeaders, coder, db, demo, server, useServer } from "./coderHarness.js";
import { events, reading } from "./eventStream.js";

// Coders at work: the study's pages hear of new sessions and answers, as
// one `results` event per interval however many coders are busy (the
// interval: studyEvents.test.ts).

/** A server whose coders' activity is an event after `coderActivityMs`; its calls of `coderActivity`, recorded. */
function serverWithEvents(coderActivityMs: number) {
  const started = createServer(db, { devMode: true, secret: "test-secret", studyEvents: { coderActivityMs } });
  useServer(started.app);
  return vi.spyOn(started.server.studyEvents, "coderActivity");
}

describe("live updates of coders' work", () => {
  it("come from new sessions and answers, not from reading", async () => {
    const activity = serverWithEvents(60_000);
    const a = coder("coder-a");
    await a.session();
    expect(activity).toHaveBeenCalledTimes(1);
    expect(activity).toHaveBeenLastCalledWith(1);
    const unit = await a.next();
    await a.session();
    expect(activity).toHaveBeenCalledTimes(1);
    expect((await a.submit(unit!.id, demo("positive"))).status).toBe(200);
    expect(activity).toHaveBeenCalledTimes(2);
    // Refused: no change
    expect((await a.submit(999_999, demo("positive"))).status).toBeGreaterThanOrEqual(400);
    expect(activity).toHaveBeenCalledTimes(2);
  });

  it("reach the study's event stream as results", async () => {
    serverWithEvents(50);
    const res = await server.request("/api/study/1/events", { headers: adminHeaders });
    expect(res.status).toBe(200);
    const stream = reading(res);
    await coder("coder-a").session();
    expect(await stream.until((t) => events(t).length > 0)).toBe(true);
    expect(events(stream.text)).toEqual([{ type: "changed", what: ["results"], by: { via: "coder" } }]);
    await stream.close();
  });
});
