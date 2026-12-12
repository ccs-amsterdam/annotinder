import { describe, expect, it } from "vitest";
import type {
  CoderChanges,
  CoderProgress,
  CoderResponse,
  CoderUnitResponse,
  DeploymentPlan,
  SessionResponse,
} from "@annotinder/contracts";

import {
  adminHeaders,
  db,
  server,
  coder,
  sentiment,
  redeploy,
  deployDrafts,
  addCoders,
  createSet,
  send,
  codersWithDetails,
  signedInCoder,
  joinByLink,
  joinSignedIn,
  quit,
  requestDeletion,
} from "./coderHarness.js";
import { query } from "./testDb.js";

// A coder who is in stays in, the way they joined and with the way of
// getting units they have: a change of how coders join or of the
// distribution is for new coders, unless the researcher says otherwise
// (contracts join.ts `ExistingCoders`), and the deploy does what they said.

const researcher = (method: string, path: string, body?: object) =>
  server.request(`/api/study/1${path}`, { method, headers: adminHeaders, body: body && JSON.stringify(body) });

/** Saves how coders join as the draft; `existingCoders`: what happens to the coders who are in. */
const putJoin = (join: object, existingCoders?: string) =>
  researcher("PUT", "", { name: "Demo", join, ...(existingCoders ? { existingCoders } : {}) });

/** Saves the draft distribution; `existingCoders`: what happens to the coders who are in. */
const putDistribution = (distribution: object, existingCoders?: string) =>
  researcher("PUT", "/distribution", { distribution, ...(existingCoders ? { existingCoders } : {}) });

const DIVIDED = { mode: "divided", divide: { priority: "random", codersPerUnit: { min: 1, max: 1 } } };

async function changes(): Promise<CoderChanges> {
  return (await (await researcher("GET", "/coder-changes")).json()) as CoderChanges;
}

/** The study's coders by participant id or name: how they joined, how they get units, whether they are blocked. */
async function standing(): Promise<Record<string, [string, string, boolean]>> {
  const all = await codersWithDetails();
  return Object.fromEntries(
    all.map((c) => [c.participantId ?? c.name ?? c.coder, [c.joinedBy, c.distribution, c.blockedAt !== null]]),
  );
}

/** The link of the participant with this id, as their browser sends it with every request. */
const linkOf = (pid: string) => ({ "x-link-secret": "demo-secret", "x-url-params": `pid=${pid}` });

/** A coder who joins by the link with this participant id (the study's link asks for one: `pid`), on a device of their own. */
function participant(pid: string) {
  const call = (path: string, init?: RequestInit) => send(pid, path, init, linkOf(pid));
  return {
    call,
    start: () => call("/session"),
    session: async () => (await call("/session")).json() as Promise<SessionResponse>,
    batch: async (count: number) =>
      ((await (await call(`/loop/loop_1/next?count=${count}`)).json()) as { units: CoderUnitResponse[] }).units,
    submit: (unitId: number) =>
      call("/variables/unit", { method: "POST", body: JSON.stringify({ unitId, variables: sentiment("positive") }) }),
    end: () => call("/end", { method: "POST", body: JSON.stringify({ item: "_end" }) }),
  };
}

/** Deploys one loop and the study's end for coders who join by the link with a participant id, all units for each. */
const deployLink = () =>
  redeploy({}, [{ ...joinByLink(undefined, { participantParam: { param: "pid" } }), end: { message: "Thank you" } }]);

async function sessions(): Promise<CoderProgress[]> {
  const res = await researcher("GET", "/sessions");
  return ((await res.json()) as { sessions: CoderProgress[] }).sessions;
}

describe("once in, always in", () => {
  it("a coder who joined by the link continues without signing in once coders sign in", async () => {
    await deployLink();
    const early = participant("P1");
    expect((await early.start()).status).toBe(200);

    // The draft asks what happens to them; the answer is kept for the deploy
    const asked = await putJoin({ signIn: true });
    expect(asked.status).toBe(409);
    expect(await asked.json()).toMatchObject({
      code: "existing_coders_choice",
      change: { choice: null, choices: ["keep", "block"], affected: { canContinue: 1, reopenable: 0, finished: 0 } },
    });
    expect((await putJoin({ signIn: true }, "move")).status).toBe(400);
    expect((await putJoin({ signIn: true }, "keep")).status).toBe(200);
    expect((await changes()).join).toMatchObject({ choice: "keep", affected: { canContinue: 1 } });
    // Nothing changes before the deploy
    expect((await early.session()).joinedBy).toBe("participant_id");

    await deployDrafts();
    expect(await changes()).toEqual({ join: null, distribution: null });
    expect(await early.batch(1)).toHaveLength(1);
    expect((await standing())["P1"]).toEqual(["participant_id", "all", false]);
    // A new coder signs in
    const late = participant("P2");
    expect((await late.start()).status).toBe(401);
    expect(Object.keys(await standing())).toEqual(["P1"]);
  });

  it("a coder who signs in still does once coders join by the link", async () => {
    await addCoders(["anna"]);
    await redeploy({}, [joinSignedIn({ mode: "all" })]);
    const anna = await signedInCoder("anna");
    const first = await anna.session();

    // Nobody is locked out by this change: nothing to ask
    expect((await putJoin({ signIn: false })).status).toBe(200);
    await deployDrafts();
    // On another device, signed in: her session
    const laptop = await signedInCoder("anna", "laptop");
    const again = await laptop.session();
    expect(again.session.coder).toBe(first.session.coder);
    expect(again.signIn).toBe("required");
    // A device that isn't signed in is a new coder, by the link
    const visitor = coder("visitor");
    expect((await visitor.session()).session.coder).not.toBe(first.session.coder);
    expect(Object.values(await standing()).map(([joinedBy]) => joinedBy)).toEqual(["invited", "public"]);
  });

  it("blocked at the deploy when the researcher says so, with their message; the coder still opens their session", async () => {
    await deployLink();
    const early = participant("P1");
    await early.start();
    const blockMessage = "We have enough coders. Thank you.";
    const put = await researcher("PUT", "", {
      name: "Demo",
      join: { signIn: true },
      existingCoders: "block",
      blockMessage,
    });
    expect(put.status).toBe(200);
    expect((await changes()).join).toMatchObject({ choice: "block", blockMessage });
    expect((await standing())["P1"]![2]).toBe(false);
    await deployDrafts();
    expect((await standing())["P1"]![2]).toBe(true);
    // Their session, closed, with the message
    expect(await early.session()).toMatchObject({ access: "blocked", blockMessage });
    const refused = await early.call("/loop/loop_1/next");
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "coder_blocked", error: blockMessage });
  });
});

describe("a draft distribution other than coders have", () => {
  /** Three coders by the link with all units: one coding, one complete (can reopen), one who quit. */
  async function threeCoders() {
    await deployLink();
    const [busy, complete, gone] = ["busy", "complete", "gone"].map(participant);
    for (const c of [busy, complete, gone]) expect((await c.start()).status).toBe(200);
    const ended = await complete!.end();
    expect(ended.status, await ended.clone().text()).toBe(200);
    await quit("gone", linkOf("gone"));
    return { busy: busy!, complete: complete!, gone: gone! };
  }

  it("asks what happens to the coders who can still continue; who finished for good isn't counted", async () => {
    await threeCoders();
    const asked = await putDistribution(DIVIDED);
    expect(asked.status).toBe(409);
    const change = {
      choice: null,
      choices: ["keep", "move", "block"],
      affected: { canContinue: 2, reopenable: 1, finished: 1 },
    };
    expect(await asked.json()).toMatchObject({ code: "existing_coders_choice", change });
    // Nothing was saved
    expect(await changes()).toEqual({ join: null, distribution: null });
    expect((await putDistribution(DIVIDED, "panel")).status).toBe(400);
    expect((await putDistribution(DIVIDED, "move")).status).toBe(200);
    expect((await changes()).distribution).toEqual({ ...change, choice: "move" });
    // The deployed distribution again: nothing to ask, the answer is forgotten
    expect((await putDistribution({ mode: "all" })).status).toBe(200);
    expect(await changes()).toEqual({ join: null, distribution: null });
    expect(await query(db, "SELECT coder_choices AS choices FROM studies WHERE id = 1")).toEqual([{ choices: {} }]);
  });

  it("move: the deploy gives the coders who can continue the new way; the plan says so", async () => {
    await threeCoders();
    await putDistribution(DIVIDED, "move");
    const { designVersionId } = (await (await researcher("GET", "/deployment")).json()) as { designVersionId: number };
    const plan = (await (
      await researcher("POST", "/deployment/check", { designVersionId, units: true })
    ).json()) as DeploymentPlan;
    expect(plan.coderChanges.distribution).toMatchObject({ choice: "move", affected: { canContinue: 2, finished: 1 } });
    expect(plan.changes.distribution).toBe(true);
    await deployDrafts();
    expect(await standing()).toEqual({
      busy: ["participant_id", "divided", false],
      complete: ["participant_id", "divided", false],
      gone: ["participant_id", "all", false],
    });
    expect(await changes()).toEqual({ join: null, distribution: null });
  });

  it("keep: they get units as before, new coders the new way, and the queue counts everyone's codings", async () => {
    const { busy } = await threeCoders();
    await putDistribution(DIVIDED, "keep");
    await deployDrafts();
    expect((await standing())["busy"]).toEqual(["participant_id", "all", false]);
    // The coder with all units codes one: it has the one coder it needs
    const all = await busy.batch(10);
    expect(all).toHaveLength(3);
    expect((await busy.submit(all[0]!.id)).status).toBe(200);
    const late = participant("late");
    expect((await late.start()).status).toBe(200);
    expect((await standing())["late"]).toEqual(["participant_id", "divided", false]);
    const divided = await late.batch(10);
    expect(divided.map((u) => u.externalId).sort()).toEqual(
      all
        .slice(1)
        .map((u) => u.externalId)
        .sort(),
    );
    // And the units a divided coder took are still the other coder's to code
    expect(await busy.batch(10)).toHaveLength(2);
  });

  it("block: the deploy blocks the coders who could continue", async () => {
    const { busy } = await threeCoders();
    await putDistribution(DIVIDED, "block");
    await deployDrafts();
    expect(await standing()).toEqual({
      busy: ["participant_id", "all", true],
      complete: ["participant_id", "all", true],
      gone: ["participant_id", "all", false],
    });
    // The default message, as nothing else was written
    expect(await busy.session()).toMatchObject({
      access: "blocked",
      blockMessage: "You can't continue in this study. Your answers are saved.",
    });
    expect((await busy.call("/loop/loop_1/next")).status).toBe(403);
    // Nor do they start a session on another device with their participant id
    const elsewhere = await send("another device", "/session", {}, linkOf("busy"));
    expect(elsewhere.status).toBe(403);
    expect(await elsewhere.json()).toMatchObject({ code: "coder_blocked" });
  });

  it("a set per coder is only for coders the researcher adds, and nobody is moved to it", async () => {
    await threeCoders();
    // Coders join by the link: refused
    const byLink = await putDistribution({ mode: "own" }, "keep");
    expect(byLink.status).toBe(400);
    expect((await putJoin({ signIn: true }, "keep")).status).toBe(200);
    const asked = await putDistribution({ mode: "own" });
    expect(asked.status).toBe(409);
    expect(await asked.json()).toMatchObject({ change: { choices: ["keep", "block"] } });
    expect((await putDistribution({ mode: "own" }, "move")).status).toBe(400);
  });
});

describe("changing coders one by one", () => {
  const update = (body: object) => researcher("POST", "/coders/update", body);

  it("gives coders another way of getting units, where they can have it", async () => {
    await redeploy({}, [joinByLink()]);
    const visitor = coder("visitor");
    await visitor.session();
    await createSet("anna", ["unit-1"], "coder_set");
    await redeploy({}, [joinSignedIn()]);
    const all = await codersWithDetails();
    const anna = all.find((c) => c.name === "anna")!;
    const byLink = all.find((c) => c.joinedBy === "public")!;
    expect([anna.distribution, byLink.distribution]).toEqual(["own", "all"]);

    const moved = await update({ coders: [anna.coder], distribution: "all" });
    expect(moved.status, await moved.clone().text()).toBe(200);
    const { coders } = (await moved.json()) as { coders: CoderResponse[] };
    expect(coders.map((c) => [c.coder, c.distribution])).toEqual([[anna.coder, "all"]]);
    expect((await (await signedInCoder("anna")).batch(10)).length).toBe(3);

    // A set of their own needs a coder who signs in; divided needs a deployed way of dividing
    const own = await update({ coders: [anna.coder, byLink.coder], distribution: "own" });
    expect(own.status).toBe(400);
    expect(((await own.json()) as { error: string }).error).toContain("A set per coder needs coders who sign in");
    expect((await update({ coders: [anna.coder], distribution: "divided" })).status).toBe(400);
    expect((await update({ coders: ["nobody12"], blocked: true })).status).toBe(404);
    expect((await standing())["anna"]).toEqual(["invited", "all", false]);
    const history = (await (await researcher("GET", "/history")).json()) as { changes: { what: string }[] };
    expect(history.changes.map((c) => c.what)).toContain("coder_changed");
  });

  it("blocks a coder, freeing the units reserved for them, and lets them back in", async () => {
    await redeploy({}, [joinByLink({ codersPerUnit: { min: 1, max: 1 } })]);
    const taker = coder("taker");
    const { session } = await taker.session();
    expect(await taker.batch(2)).toHaveLength(2);
    const leases = () => query<{ n: number }>(db, "SELECT count(*)::int AS n FROM unit_leases WHERE study_id = 1");
    expect((await leases())[0]!.n).toBe(2);

    expect((await update({ coders: [session.coder], blocked: true })).status).toBe(200);
    expect((await leases())[0]!.n).toBe(0);
    const refused = await taker.call("/loop/loop_1/next");
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: "coder_blocked" });
    // Their units go to the next coder
    expect(await coder("next").batch(3)).toHaveLength(3);

    expect((await update({ coders: [session.coder], blocked: false })).status).toBe(200);
    expect((await taker.call("/session")).status).toBe(200);
  });

  it("blocks with the researchers' message; the coder keeps their session, Stop for good and deletion", async () => {
    await redeploy({}, [joinByLink()]);
    const taker = coder("blocked");
    const { session } = await taker.session();
    const blockMessage = "We have all the answers we need.\nThank you for your help.";
    expect((await update({ coders: [session.coder], blocked: true, blockMessage })).status).toBe(200);
    const [listed] = (await codersWithDetails()).filter((c) => c.coder === session.coder);
    expect(listed).toMatchObject({ blockMessage, access: "blocked" });

    // What they still may: their session with the message, the continue link and devices
    expect(await taker.session()).toMatchObject({ access: "blocked", blockMessage });
    for (const path of ["/continue", "/devices"]) expect((await taker.call(path)).status, path).toBeLessThan(300);
    // Everything else: refused, with the message
    for (const [path, init] of [
      ["/loop/loop_1/next", undefined],
      ["/display", { method: "POST", body: "{}" }],
      ["/end", { method: "POST", body: "{}" }],
    ] as const) {
      const refused = await taker.call(path, init);
      expect(refused.status, path).toBe(403);
      expect(await refused.json()).toMatchObject({ code: "coder_blocked", error: blockMessage });
    }
    // Stop for good, then ask for deletion
    const key = await quit("blocked");
    expect((await requestDeletion(key)).status).toBe(204);
    expect(await taker.session()).toMatchObject({ access: "blocked", deletionRequest: expect.anything() });

    // Let back in: the message is gone
    expect((await update({ coders: [session.coder], blocked: false })).status).toBe(200);
    const [unblocked] = (await codersWithDetails()).filter((c) => c.coder === session.coder);
    expect(unblocked).toMatchObject({ blockedAt: null, blockMessage: null, access: "finished" });
  });
});

describe("a session's first completion", () => {
  it("is kept when the coder reopens the session and completes it again", async () => {
    await deployLink();
    const c = participant("P1");
    await c.start();
    expect((await sessions())[0]!.firstCompleted).toBeNull();
    expect((await c.end()).status).toBe(200);
    const [first] = await sessions();
    expect(first!.firstCompleted).toBe(first!.ended!.at);

    // As if that was a while ago
    await query(db, "UPDATE coder_sessions SET first_completed = '2026-01-01T00:00:00.000Z'");
    expect((await c.call("/reopen", { method: "POST" })).status).toBeLessThan(300);
    expect((await sessions())[0]).toMatchObject({ ended: null, firstCompleted: "2026-01-01T00:00:00.000Z" });
    expect((await c.end()).status).toBe(200);
    const [again] = await sessions();
    expect(again!.firstCompleted).toBe("2026-01-01T00:00:00.000Z");
    expect(again!.ended!.at).not.toBe("2026-01-01T00:00:00.000Z");
  });

  it("a session that ends another way was never completed", async () => {
    await deployLink();
    const c = participant("P1");
    await c.start();
    await quit("P1", linkOf("P1"));
    expect((await sessions())[0]).toMatchObject({ ended: { outcome: "quit" }, firstCompleted: null });
  });
});
