import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { adminHeaders, coder, db, dbAnnotations, listOf, reach, redeploy, sentiment, server } from "./coderHarness.js";

// A study's time to finish (Settings, "Time limits"): after it a coder's
// session is closed for them, "time's up"; their answers stay.

/** Saves the study's time to finish. */
async function setTimeToFinish(limits: { finishMinutes?: number | null; finishBy?: Date | null }): Promise<void> {
  const res = await server.request("/api/study/1", {
    method: "PUT",
    headers: adminHeaders,
    body: JSON.stringify({ name: "Demo", ...limits }),
  });
  expect(res.status).toBe(200);
}

/** The session started `minutes` ago. */
async function startedAgo(sessionId: number, minutes: number): Promise<void> {
  await db.execute(
    sql`UPDATE coder_sessions SET created = now() - ${minutes} * interval '1 minute' WHERE id = ${sessionId}`,
  );
}

describe("the time to finish", () => {
  it("tells the coder their deadline, and closes the session after it; the answers stay", async () => {
    await redeploy({});
    await setTimeToFinish({ finishMinutes: 60 });
    const c = coder("late");
    const unit = await c.next();
    expect((await c.submit(unit!.id, sentiment("neutral"))).ok).toBe(true);
    const open = await c.session();
    expect(open.access).toBe("open");
    expect(new Date(open.deadline!).getTime()).toBeGreaterThan(Date.now() + 59 * 60_000);

    await startedAgo(open.sessionId, 61);
    expect((await c.session()).access).toBe("timed_out");
    const refused = await c.call("/loop/loop_1/next");
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "time_up" });
    expect(await dbAnnotations()).toHaveLength(1);
    // Stopping for good still works
    expect((await c.call("/quit", { method: "POST" })).status).toBe(200);
  });

  it("opens the session again when the researchers give more time", async () => {
    await redeploy({});
    await setTimeToFinish({ finishMinutes: 60 });
    const c = coder("given-more");
    await startedAgo((await c.session()).sessionId, 61);
    expect((await c.session()).access).toBe("timed_out");
    await setTimeToFinish({ finishMinutes: null });
    const session = await c.session();
    expect(session).toMatchObject({ access: "open", deadline: null });
  });

  it("keeps a coder who finished before it finished; going back ends at the deadline", async () => {
    await redeploy({});
    await setTimeToFinish({ finishMinutes: 60 });
    const c = coder("early");
    const unit = await c.next();
    await c.submit(unit!.id, sentiment("neutral"));
    const ended = (await (await c.call("/end", { method: "POST", body: "{}" })).json()) as {
      reopen: { until: string };
    };
    const { deadline, sessionId } = await c.session();
    // The reopen time (three hours) is cut at the deadline
    expect(ended.reopen.until).toBe(deadline);

    await startedAgo(sessionId, 61);
    expect(await c.session()).toMatchObject({ access: "finished", reopen: null });
    expect((await c.call("/reopen", { method: "POST" })).status).toBe(409);
  });

  it("counts a date to finish before, also on the Coders page", async () => {
    await redeploy({});
    await coder("dated").next();
    const finished = coder("done-in-time");
    await finished.next();
    await finished.call("/end", { method: "POST", body: "{}" });
    await setTimeToFinish({ finishBy: new Date(Date.now() - 60_000) });
    expect((await coder("dated").session()).access).toBe("timed_out");
    const coders = (await listOf("coders")) as { access: string }[];
    expect(coders.map((x) => x.access).sort()).toEqual(["finished", "timed_out"]);
  });
});

describe("a balanced draw", () => {
  const arm = {
    type: "experiment",
    name: "arm",
    variable: { type: "experiment", draw: "balanced", options: [{ value: "a" }, { value: "b" }] },
  };

  it("counts only coders who are active or finished: not those whose time ran out, nor blocked coders", async () => {
    await redeploy({}, [arm]);
    await setTimeToFinish({ finishMinutes: 60 });
    const first = coder("x1");
    expect(await reach(first, "arm")).toEqual([{ value: "a" }]);
    expect(await reach(coder("x2"), "arm")).toEqual([{ value: "b" }]);
    // x1 ran out of time: their place is free
    await startedAgo((await first.session()).sessionId, 61);
    expect(await reach(coder("x3"), "arm")).toEqual([{ value: "a" }]);
    // x3 finished: they keep their place; x2 is blocked: their place is free
    await coder("x3").call("/end", { method: "POST", body: "{}" });
    const x2 = (await coder("x2").session()).session.coder;
    await db.execute(sql`UPDATE coders SET blocked_at = now() WHERE coder = ${x2}`);
    expect(await reach(coder("x4"), "arm")).toEqual([{ value: "b" }]);
  });
});
