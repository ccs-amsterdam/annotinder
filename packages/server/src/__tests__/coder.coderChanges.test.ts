import { describe, expect, it } from "vitest";
import type {
  CoderChanges,
  CoderProgress,
  CoderResponse,
  CoderUnitResponse,
  DeploymentPlan,
  DistributionResponse,
  LinkResponse,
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
// getting units they have: a change of how coders join is for new coders,
// unless the researcher says otherwise (contracts join.ts `ExistingCoders`),
// and the deploy does what they said. Once coders are in, how coders get
// units changes only to Mixed, where they keep their way.

const researcher = (method: string, path: string, body?: object) =>
  server.request(`/api/study/1${path}`, { method, headers: adminHeaders, body: body && JSON.stringify(body) });

/** Saves how coders join as the draft; `existingCoders`: what happens to the coders who are in. */
const putJoin = (join: object, existingCoders?: string) =>
  researcher("PUT", "", { name: "Demo", join, ...(existingCoders ? { existingCoders } : {}) });

/** Saves the draft distribution. */
const putDistribution = (distribution: object) => researcher("PUT", "/distribution", { distribution });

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
const linkOf = (pid: string, secret = "demo-secret") => ({ "x-link-secret": secret, "x-url-params": `pid=${pid}` });

/** A coder who joins by the link (`secret`) with this participant id (the study's link asks for one: `pid`), on a device of their own. */
function participant(pid: string, secret?: string) {
  const call = (path: string, init?: RequestInit) => send(pid, path, init, linkOf(pid, secret));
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
    expect(await changes()).toEqual({ join: null });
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

describe("one way, or Mixed", () => {
  /** Three coders by the link with all units: one coding, one complete (can reopen), one who quit. */
  async function threeCoders() {
    await deployLink();
    const [busy, complete, gone] = ["busy", "complete", "gone"].map((pid) => participant(pid));
    for (const c of [busy, complete, gone]) expect((await c.start()).status).toBe(200);
    const ended = await complete!.end();
    expect(ended.status, await ended.clone().text()).toBe(200);
    await quit("gone", linkOf("gone"));
    return { busy: busy!, complete: complete!, gone: gone! };
  }

  const distribution = async () => (await (await researcher("GET", "/distribution")).json()) as DistributionResponse;
  const activeLinks = async () =>
    ((await (await researcher("GET", "/links")).json()) as { links: LinkResponse[] }).links.filter((l) => !l.retiredAt);

  it("once coders are in, one way changes only to Mixed; nothing is asked", async () => {
    await threeCoders();
    expect((await distribution()).inUse).toEqual(["all"]);
    const refused = await putDistribution(DIVIDED);
    expect(refused.status).toBe(409);
    expect(await refused.json()).toMatchObject({ code: "coders_other_way" });
    // Their own way again: allowed (who finished for good doesn't count)
    expect((await putDistribution({ mode: "all" })).status).toBe(200);
    const mixed = { mode: "mixed", divide: DIVIDED.divide };
    expect((await putDistribution(mixed)).status).toBe(200);
    expect(await changes()).toEqual({ join: null });
    await deployDrafts();
    expect((await distribution()).deployed).toEqual(mixed);
    // The coders who are in keep their way
    expect(Object.values(await standing()).map(([, way]) => way)).toEqual(["all", "all", "all"]);
  });

  it("a Mixed study has a link per way: a new coder gets the way of the link they joined by", async () => {
    const { busy } = await threeCoders();
    await putDistribution({ mode: "mixed", divide: DIVIDED.divide });
    await deployDrafts();
    const links = await activeLinks();
    expect(links.map((l) => [l.secret === "demo-secret", l.distribution])).toEqual([
      [true, "all"],
      [false, "divided"],
    ]);
    // The coder with all units codes one: it has the one coder it needs
    const all = await busy.batch(10);
    expect(all).toHaveLength(3);
    expect((await busy.submit(all[0]!.id)).status).toBe(200);
    const late = participant("late", links[1]!.secret);
    expect((await late.start()).status).toBe(200);
    expect((await standing())["late"]).toEqual(["participant_id", "divided", false]);
    const divided = await late.batch(10);
    expect(divided.map((u) => u.externalId).sort()).toEqual(
      all
        .slice(1)
        .map((u) => u.externalId)
        .sort(),
    );
    expect((await standing())["early"]).toBeUndefined();
    expect((await participant("early").start()).status).toBe(200);
    expect((await standing())["early"]).toEqual(["participant_id", "all", false]);
  });

  it("back to one way once every coder who can still continue has it; the other link is retired", async () => {
    await threeCoders();
    await putDistribution({ mode: "mixed", divide: DIVIDED.divide });
    await deployDrafts();
    const late = participant("late", (await activeLinks())[1]!.secret);
    expect((await late.start()).status).toBe(200);
    expect((await distribution()).inUse).toEqual(["all", "divided"]);
    expect((await putDistribution({ mode: "all" })).status).toBe(409);
    // Blocked, they can't continue: every coder who can has all units
    const lateId = (await codersWithDetails()).find((c) => c.participantId === "late")!.coder;
    expect((await researcher("POST", "/coders/update", { coders: [lateId], blocked: true })).status).toBe(200);
    expect((await distribution()).inUse).toEqual(["all"]);
    expect((await putDistribution({ mode: "all" })).status).toBe(200);
    await deployDrafts();
    expect((await activeLinks()).map((l) => [l.secret, l.distribution])).toEqual([["demo-secret", "all"]]);
  });

  it("the deploy refuses one way a coder who is in doesn't have (one joined another way since it was saved)", async () => {
    await threeCoders();
    await putDistribution({ mode: "mixed", divide: DIVIDED.divide });
    await deployDrafts();
    expect((await putDistribution({ mode: "all" })).status).toBe(200);
    expect((await participant("late", (await activeLinks())[1]!.secret).start()).status).toBe(200);
    const { designVersionId } = (await (await researcher("GET", "/deployment")).json()) as { designVersionId: number };
    const plan = (await (
      await researcher("POST", "/deployment/check", { designVersionId, units: true })
    ).json()) as DeploymentPlan;
    expect(plan.errors).toEqual([
      expect.objectContaining({
        code: "distribution_invalid",
        params: { problems: [expect.stringContaining("Mixed")] },
      }),
    ]);
  });

  it("coders added by email get the way chosen when adding them, in a Mixed study only", async () => {
    await redeploy({}, [joinSignedIn({ mode: "all" })]);
    const add = (body: object) => researcher("POST", "/coders", body);
    const one = [{ email: "bo@example.org" }];
    expect((await add({ coders: one, distribution: "own" })).status).toBe(400);
    expect((await add({ coders: one })).status).toBe(201);
    expect((await putDistribution({ mode: "mixed" })).status).toBe(200);
    await deployDrafts();
    expect((await add({ coders: [{ email: "cy@example.org" }] })).status).toBe(400);
    // Units that still need coders needs their numbers
    expect((await add({ coders: [{ email: "cy@example.org" }], distribution: "divided" })).status).toBe(400);
    const made = await add({ coders: [{ email: "cy@example.org" }], distribution: "own" });
    expect(made.status).toBe(201);
    expect(((await made.json()) as { coders: CoderResponse[] }).coders.map((c) => c.distribution)).toEqual(["own"]);
    // Coders who sign in without signing up: one link (it makes no coders)
    expect(await activeLinks()).toHaveLength(1);
  });
});

describe("changing coders one by one", () => {
  const update = (body: object) => researcher("POST", "/coders/update", body);

  it("gives coders another way of getting units in a Mixed study, where they can have it", async () => {
    await redeploy({}, [joinByLink()]);
    const visitor = coder("visitor");
    await visitor.session();
    await createSet("anna", ["unit-1"], "coder_set");
    const anna = (await codersWithDetails()).find((c) => c.name === "anna")!;
    // With one way for every coder: no way of their own
    expect((await update({ coders: [anna.coder], distribution: "own" })).status).toBe(400);
    await redeploy({}, [joinSignedIn({ mode: "mixed" })]);
    const byLink = (await codersWithDetails()).find((c) => c.joinedBy === "public")!;
    expect([anna.distribution, byLink.distribution]).toEqual(["all", "all"]);

    const moved = await update({ coders: [anna.coder], distribution: "own" });
    expect(moved.status, await moved.clone().text()).toBe(200);
    const { coders } = (await moved.json()) as { coders: CoderResponse[] };
    expect(coders.map((c) => [c.coder, c.distribution])).toEqual([[anna.coder, "own"]]);
    expect((await (await signedInCoder("anna")).batch(10)).length).toBe(1);

    // A set of their own needs a coder who signs in; divided needs a deployed way of dividing
    const own = await update({ coders: [anna.coder, byLink.coder], distribution: "own" });
    expect(own.status).toBe(400);
    expect(((await own.json()) as { error: string }).error).toContain("A set per coder needs coders who sign in");
    expect((await update({ coders: [anna.coder], distribution: "divided" })).status).toBe(400);
    expect((await update({ coders: ["nobody12"], blocked: true })).status).toBe(404);
    expect((await standing())["anna"]).toEqual(["invited", "own", false]);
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
