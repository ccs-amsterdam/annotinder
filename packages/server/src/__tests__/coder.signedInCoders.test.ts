import { describe, expect, it } from "vitest";
import type { DeploymentStatus, SessionResponse } from "@annotinder/contracts";
import { RELEASE, splitDesignItems } from "@annotinder/contracts";
import { sql } from "drizzle-orm";
import { query } from "./testDb.js";
import { createApp } from "../app.js";
import type { Store } from "../runtime/store.js";

import {
  adminHeaders,
  db,
  server,
  restart,
  send,
  coder,
  sentiment,
  unitByExternalId,
  sentimentQuestion,
  redeploy,
  deployDrafts,
  draftUnit,
  createSet,
  addCoders,
  coderId,
  coderIds,
  studyLink,
  signedInCoder,
  signIn,
  links,
  crowdSession,
  teamSession,
  setWho,
  setDistribution,
  designFor,
  useServer,
  devices,
} from "./coderHarness.js";

describe("coders", () => {
  const coders = teamSession();
  /** The units a coder gets, finishing each. */
  const order = async (c: ReturnType<typeof coder>, loop = "loop_1") => {
    const seen: string[] = [];
    for (let u = await c.next(loop); u; u = await c.next(loop)) {
      seen.push(u.externalId);
      await c.submit(u.id, sentiment("positive"));
    }
    return seen;
  };

  it("one link: each coder signs in and gets the units whose coder_set holds them, and the overlap units", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await createSet("bob", ["unit-2", "unit-1"], "coder_set"); // unit-1: anna;bob
    await createSet("overlap", ["unit-3"], "test_set");
    await redeploy({ units: { overlap: "before" } }, [coders]);
    const secret = await studyLink();
    const anna = await signedInCoder("anna");
    // Who the coder is: their id, and for their own session their name and pseudo-ID
    const { session, sessionId } = await anna.session();
    expect(session).toMatchObject({ coder: await coderId("anna"), coder_name: "anna", pseudo_id: expect.any(String) });
    expect(await order(anna)).toEqual(["unit-3", "unit-1"]);
    expect(await order(await signedInCoder("bob"))).toEqual(["unit-3", "unit-1", "unit-2"]);
    // Signing in on another device continues the coder's session
    expect((await (await signedInCoder("anna", "anna-2")).session()).sessionId).toBe(sessionId);

    // Signing in is enough on any device: no continue link, no device list
    for (const [path, method] of [
      ["/continue", "GET"],
      ["/continue/new", "POST"],
      ["/devices", "GET"],
      ["/devices/1", "DELETE"],
    ]) {
      const refused = await anna.call(path!, { method });
      expect(refused.status).toBe(403);
      expect(await refused.json()).toMatchObject({ code: "continue_not_allowed" });
    }

    // A new coder gets units at the next deploy, on the same link
    await createSet("carol", ["unit-3"], "coder_set");
    await deployDrafts();
    expect(await studyLink()).toBe(secret);
    expect(await order(await signedInCoder("carol"))).toEqual(["unit-3"]);
    // A column the design uses can't be deleted
    expect(
      (await server.request("/api/study/1/sets/coder_set", { method: "DELETE", headers: adminHeaders })).status,
    ).toBe(409);
  });

  it("signing in with another account on a device moves it to that coder's session", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await createSet("bob", ["unit-2"], "coder_set");
    await redeploy({}, [coders]);
    const secret = await studyLink();
    const anna = await (await signedInCoder("anna", "shared")).session();
    // bob signs in on the same device: its session stays anna's until the page asks to follow the login
    const annaDevice = devices.get("shared")!.cookies.get("annotinder_device")!;
    await signIn("shared", "bob@example.org");
    devices.get("shared")!.cookies.set("annotinder_device", annaDevice);
    const asked = (headers: Record<string, string> = {}) =>
      send("shared", "/session", {}, { "x-link-secret": secret, ...headers });
    expect(((await (await asked()).json()) as SessionResponse).sessionId).toBe(anna.sessionId);
    const bob = (await (await asked({ "x-use-login": "1" })).json()) as SessionResponse;
    expect(bob.session.coder).toBe(await coderId("bob"));
    expect(((await (await asked()).json()) as SessionResponse).sessionId).toBe(bob.sessionId);
    // Back to anna: her own session again
    await signIn("shared", "anna@example.org");
    devices.get("shared")!.cookies.set("annotinder_device", annaDevice);
    expect(((await (await asked({ "x-use-login": "1" })).json()) as SessionResponse).sessionId).toBe(anna.sessionId);
  });

  it("the coder home lists a study the coder has units in before they open it, with its link", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await createSet("bob", [], "coder_set");
    await redeploy({}, [coders]);
    const home = async (email: string) => {
      await signIn("home", email);
      const cookie = [...devices.get("home")!.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
      const res = await server.request("/api/coder/sessions", { headers: { "x-annotinder": "1", cookie } });
      return (await res.json()) as { deployment: string; started: string | null; link?: string }[];
    };
    expect(await home("ANNA@example.org")).toEqual([
      expect.objectContaining({ deployment: "demostudy001", started: null, units: 0, link: await studyLink() }),
    ]);
    // Without units, nothing to open
    expect(await home("bob@example.org")).toEqual([]);
    // Once opened, it is a session: listed once, without the link
    await (await signedInCoder("anna")).session();
    const opened = await home("anna@example.org");
    expect(opened).toHaveLength(1);
    expect(opened[0]!.started).not.toBeNull();
    expect(opened[0]).not.toHaveProperty("link");
  });

  it("the coder home lists a team's survey (no unit blocks) to every coder, without a coder set", async () => {
    await addCoders([{ name: "anna", email: "anna@example.org" }]);
    const age = { type: "question", name: "age", variable: { type: "numeric", question: "Age?" } };
    const { who, ...design } = await designFor([teamSession(), age]);
    void who;
    await setDistribution({ mode: "own" });
    const saved = await server.request("/api/study/1/design", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify(design),
    });
    const { id } = (await saved.json()) as { id: number };
    const deployed = await server.request("/api/study/1/deployment", {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ designVersionId: id, units: true }),
    });
    expect(deployed.status, await deployed.clone().text()).toBe(200);
    await signIn("home", "anna@example.org");
    const cookie = [...devices.get("home")!.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    const home = await server.request("/api/coder/sessions", { headers: { "x-annotinder": "1", cookie } });
    expect(await home.json()).toEqual([expect.objectContaining({ deployment: "demostudy001", started: null })]);
  });

  it("with units divided automatically, every coder who signs in starts without a coder set", async () => {
    await addCoders([
      { name: "anna", email: "anna@example.org" },
      { name: "bob", email: "bob@example.org" },
    ]);
    await redeploy({}, [teamSession({ mode: "divided", divide: {} })]);
    // The coder home offers it to every coder who signs in
    await signIn("home", "bob@example.org");
    const cookie = [...devices.get("home")!.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
    const home = await server.request("/api/coder/sessions", { headers: { "x-annotinder": "1", cookie } });
    expect(await home.json()).toEqual([expect.objectContaining({ deployment: "demostudy001", started: null })]);
    const units = [...(await order(await signedInCoder("anna"))), ...(await order(await signedInCoder("bob")))];
    expect(units.sort()).toEqual(["unit-1", "unit-2", "unit-3"]);
  });

  it("only the coders' addresses: without a login, or with another address, the link doesn't start", async () => {
    await addCoders([
      { name: "anna", email: "a@example.org" },
      { name: "bob", email: "b@example.org" },
    ]);
    await createSet("anna", ["unit-1"], "coder_set");
    await createSet("bob", ["unit-2"], "coder_set");
    await redeploy({}, [teamSession()]);
    const secret = await studyLink();
    expect(await (await send("anon", "/session", {}, { "x-link-secret": secret })).json()).toMatchObject({
      code: "auth_required",
    });
    await signIn("stranger", "c@example.org");
    expect(await (await send("stranger", "/session", {}, { "x-link-secret": secret })).json()).toMatchObject({
      code: "email_not_allowed",
    });
    await signIn("b", "B@example.org");
    const b = coder("b", secret);
    expect((await b.session()).session).toMatchObject({ coder: await coderId("bob"), email: "b@example.org" });
    expect(await order(b)).toEqual(["unit-2"]);
    // The session keeps the address it was started with, in lower case
    expect(await query(db, "SELECT coder, email FROM coder_sessions")).toEqual([
      { coder: await coderId("bob"), email: "b@example.org" },
    ]);
  });

  it("signing in needs an email address for every coder with units; a set per coder needs coder_set", async () => {
    await addCoders(["anna", { name: "bob", email: "b@example.org" }, "carl"]);
    await createSet("anna", ["unit-1"], "coder_set");
    await createSet("bob", ["unit-2"], "coder_set");
    // Coders made before an address was required: anna and carl have none
    await db.execute(sql`UPDATE coders SET email = NULL WHERE name IN ('anna', 'carl')`);
    await setWho({ kind: "team" });
    await setDistribution({ mode: "own" });
    const design = await server.request("/api/study/1/design", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify(
        splitDesignItems([
          {
            type: "unit_loop",
            id: "loop_1",
            units: {},
            children: [{ type: "layout", template: "" }, sentimentQuestion],
          },
        ]),
      ),
    });
    const { id } = (await design.json()) as { id: number };
    const deploy = await server.request("/api/study/1/deployment", {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ designVersionId: id, units: true }),
    });
    expect(deploy.status).toBe(400);
    expect(await deploy.json()).toMatchObject({
      code: "deploy_invalid",
      error: expect.stringContaining("1 coder has none."),
      deployIssues: [expect.objectContaining({ code: "coders_without_email" })],
    });
    // A text field isn't a column with a role
    expect(
      (
        await server.request("/api/study/1/sets/text", {
          method: "PUT",
          headers: adminHeaders,
          body: JSON.stringify({ sets: [] }),
        })
      ).status,
    ).toBe(400);
  });

  it("a set per coder without coder_set gives nobody units: the draft saves, deploying is refused", async () => {
    await setWho({ kind: "team" });
    await setDistribution({ mode: "own" });
    const design = await server.request("/api/study/1/design", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify(
        splitDesignItems([
          {
            type: "unit_loop",
            id: "loop_1",
            units: {},
            children: [{ type: "layout", template: "" }, sentimentQuestion],
          },
        ]),
      ),
    });
    expect(design.status).toBe(201);
    const { id } = (await design.json()) as { id: number };
    const deploy = await server.request("/api/study/1/deployment", {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ designVersionId: id, units: true }),
    });
    expect(await deploy.json()).toMatchObject({
      code: "deploy_invalid",
      error: expect.stringContaining("the units have no coder_set column yet"),
    });
  });

  it("no units yet: none, until the next deploy brings them, as it brings new units", async () => {
    await createSet("anna", [], "coder_set");
    await redeploy({}, [coders]);
    const anna = await signedInCoder("anna");
    expect(await anna.next()).toBeNull();
    const set = await createSet("anna", ["unit-2"], "coder_set");
    expect(await anna.next()).toBeNull();
    const deployed = await deployDrafts();
    expect((await anna.next())!.id).toBe(set[0]);
    // A new version that changed the units, not the design
    const versions = (await (
      await server.request("/api/study/1/deployment/versions", { headers: adminHeaders })
    ).json()) as { version: number; changes: unknown }[];
    expect(versions[0]).toMatchObject({
      version: deployed.version,
      changes: { design: false, units: { added: 0, changed: 0, removed: 0, sets: true } },
    });
    // With the release (and commit) it ran on
    expect(versions[0]).toMatchObject({ client: { release: RELEASE, commit: expect.any(String) } });

    // Without coders: every unit; new units join with the next deploy
    await redeploy({});
    const c = coder("all");
    await order(c);
    const { data: before } = await draftUnit((await unitByExternalId("unit-1")).id);
    const upload = await server.request("/api/study/1/units", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ units: [{ externalId: "unit-new", data: { ...before, text: "New" } }] }),
    });
    expect(upload.status, await upload.clone().text()).toBe(201);
    const pending = (await (
      await server.request("/api/study/1/deployment/pending", { headers: adminHeaders })
    ).json()) as { units: object };
    expect(pending.units).toEqual({ added: 1, changed: 0, removed: 0, sets: false });
    expect(await c.next()).toBeNull();
    await deployDrafts();
    expect((await c.next())!.externalId).toBe("unit-new");
  });

  it("coders who got new units are told once, and a finished session opens again for them", async () => {
    await server.request("/api/study/1", {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ name: "Demo", reopenMinutes: null }),
    });
    await createSet("anna", ["unit-1"], "coder_set");
    await redeploy({}, [coders]);
    const anna = await signedInCoder("anna");
    const first = await anna.next();
    await anna.submit(first!.id, sentiment("neutral"));
    expect(await anna.next()).toBeNull();
    await anna.call("/end", { method: "POST", body: "{}" });
    expect((await anna.session()).newUnits).toBeNull();

    await createSet("anna", ["unit-1", "unit-2"], "coder_set");
    await deployDrafts();
    const back = await anna.session();
    expect(back.newUnits).toEqual({ count: 1, message: "1 new units were added for you." });
    expect(back.ended).toBeNull();
    expect((await anna.next())!.externalId).toBe("unit-2");
    expect((await anna.session()).newUnits).toBeNull();

    // The message is the deployment's: changed or turned off on deploy
    const current = (await (await server.request("/api/study/1/deployment", { headers: adminHeaders })).json()) as {
      designVersionId: number;
      newUnitsMessage: string | null;
    };
    expect(current.newUnitsMessage).toBe("{n} new units were added for you.");
    await createSet("anna", ["unit-1", "unit-2", "unit-3"], "coder_set");
    const res = await server.request("/api/study/1/deployment", {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ designVersionId: current.designVersionId, units: true, newUnitsMessage: "More: {n}" }),
    });
    expect(res.status).toBe(200);
    expect((await anna.session()).newUnits).toEqual({ count: 1, message: "More: 1" });
  });

  it("entering the next loop isn't new units", async () => {
    const second = {
      type: "unit_loop",
      id: "loop_2",
      label: "second",
      children: [
        { type: "layout", template: "" },
        { type: "question", name: "other", variable: { type: "confirm", question: "?" } },
      ],
    };
    await createSet("anna", ["unit-1", "unit-2"], "coder_set");
    await redeploy({}, [coders, second]);
    const anna = await signedInCoder("anna");
    expect((await anna.session()).newUnits).toBeNull();
    for (const loop of ["loop_1", "loop_2"]) {
      await anna.next(loop);
      expect((await anna.session()).newUnits).toBeNull();
    }
  });

  it("a submitted unit tells the coder when their units changed", async () => {
    await createSet("anna", ["unit-1", "unit-2"], "coder_set");
    await redeploy({}, [coders]);
    const anna = await signedInCoder("anna");
    await anna.session();
    const first = await anna.next();
    expect(await (await anna.submit(first!.id, sentiment("neutral"))).json()).toEqual({});

    await createSet("anna", ["unit-1", "unit-2", "unit-3"], "coder_set");
    await deployDrafts();
    const second = await anna.next();
    expect(await (await anna.submit(second!.id, sentiment("neutral"))).json()).toEqual({ unitsChanged: true });
    // Loading the session again tells them, once
    expect((await anna.session()).newUnits).toMatchObject({ count: 1 });
    const third = await anna.next();
    expect(await (await anna.submit(third!.id, sentiment("neutral"))).json()).toEqual({});
  });

  it("a session that can't be reopened any more isn't told of new units", async () => {
    let now = Date.now();
    useServer(restart({ now: () => now }));
    await createSet("anna", ["unit-1"], "coder_set");
    await redeploy({}, [coders]);
    const anna = await signedInCoder("anna");
    await anna.submit((await anna.next())!.id, sentiment("neutral"));
    await anna.call("/end", { method: "POST", body: "{}" });
    await anna.session();
    now += 25 * 60 * 60 * 1000;
    await createSet("anna", ["unit-1", "unit-2"], "coder_set");
    await deployDrafts();
    const late = await anna.session();
    expect(late.newUnits).toBeNull();
    expect(late.ended).toMatchObject({ outcome: "complete" });
  });
});

describe("assignment edge cases (review of the unit assignment)", () => {
  it("divided units are counted per group: a unit in two groups is coded in each", async () => {
    // unit-1 is `a;b`: in both groups
    await createSet("a", ["unit-1", "unit-2"], "framing");
    await createSet("b", ["unit-1", "unit-3"], "framing");
    await redeploy({}, [crowdSession({ codersPerUnit: { max: 1 } })]);
    const x = coder("x");
    const y = coder("y");
    // Each coder gets a unit of their group; unit-1 counts in each group's queue
    const [ux, uy] = await Promise.all([x.next(), y.next()]);
    expect(ux).not.toBeNull();
    expect(uy).not.toBeNull();
    const groups = [(await x.session()).session["groups.framing"], (await y.session()).session["groups.framing"]];
    expect(groups.sort()).toEqual(["a", "b"]);
    const status = (await (
      await server.request("/api/study/1/deployment/status", { headers: adminHeaders })
    ).json()) as DeploymentStatus;
    expect(status.sources.map((s) => [s.set, s.totalUnits, s.leasedUnits]).sort()).toEqual([
      ["groups.framing=a | divided", 2, 1],
      ["groups.framing=b | divided", 2, 1],
    ]);
  });

  it("loops with the same columns and part but another overlap count each get their own", async () => {
    await createSet("overlap", ["unit-1", "unit-2", "unit-3"], "test_set");
    const first = {
      type: "unit_loop",
      id: "loop_1",
      label: "first",
      units: { overlap: "ignore" },
      children: [
        { type: "layout", template: "" },
        { type: "question", name: "other", variable: { type: "confirm", question: "?" } },
      ],
    };
    await redeploy({ units: { overlap: "before" } }, [crowdSession(), first]);
    const c = coder("c");
    // Loop 2 first: the order in which a server computes them doesn't matter
    const second = (await c.batch(20, "loop_2")).length;
    const one = (await c.batch(20, "loop_1")).length;
    expect(second - one).toBe(3);
  });

  it("hands out the same unfinished unit again, and marks each loop the coder reached", async () => {
    const before = {
      type: "unit_loop",
      id: "loop_1",
      label: "before",
      units: {},
      children: [
        { type: "layout", template: "" },
        { type: "question", name: "other", variable: { type: "confirm", question: "?" } },
      ],
    };
    await redeploy({ units: { overlap: "ignore" } }, [before]);
    const c = coder("c");
    const first = await c.next("loop_2");
    expect((await c.next("loop_2"))!.id).toBe(first!.id);
    expect(await c.next("loop_1")).not.toBeNull();
    const { sessionId } = await c.session();
    const [stored] = await query<{ assignments: Record<string, unknown> }>(
      db,
      "SELECT assignments FROM coder_sessions WHERE id = $1",
      [sessionId],
    );
    expect(stored.assignments).toEqual({ loop_1: { at: expect.any(Number) }, loop_2: { at: expect.any(Number) } });
    // The units follow from the session: no branch to choose (an old client's `branch` is ignored)
    expect((await c.call("/loop/loop_2/next?branch=3")).status).toBe(200);
  });

  it("a group given twice at once has one value, in the session and the units", async () => {
    await createSet("p1", ["unit-1"], "part");
    await createSet("p2", ["unit-2", "unit-3"], "part");
    await redeploy({}, []);
    // The balance gives p1 (random() = 0); just after it read the groups, another request of this coder got p2
    let between: ((store: Store) => Promise<void>) | null = null;
    const racing = (store: Store): Store =>
      new Proxy(store, {
        get(target, prop, receiver) {
          const value = Reflect.get(target, prop, receiver);
          if (typeof value !== "function") return value;
          if (prop === "locked")
            return (key: string, fn: (s: Store) => Promise<unknown>) => target.locked(key, (s) => fn(racing(s)));
          return async (...args: unknown[]) => {
            const result = await (value as (...a: unknown[]) => unknown).apply(target, args);
            const finish = between;
            if (finish && prop === "groupedCoders") {
              between = null;
              await finish(target);
            }
            return result;
          };
        },
      });
    useServer(createApp(db, { secret: "test-secret", runtime: { random: () => 0 }, wrapStore: racing, devMode: true }));
    const c = coder("c");
    const { sessionId } = await c.session();
    between = async (store) => void (await store.setSessionValue(sessionId, "groups.part", "p2"));
    const unit = await c.next();
    expect(between).toBeNull();
    expect((await c.session()).session["groups.part"]).toBe("p2");
    expect(unit!.externalId).toBe("unit-2");
  });

  it("coders keep the units they coded when the column changes; the new coder gets them too", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await createSet("bob", ["unit-2"], "coder_set");
    await redeploy({}, [teamSession()]);
    const anna = await signedInCoder("anna");
    const unit1 = await anna.next();
    expect((await anna.submit(unit1!.id, sentiment("positive"))).status).toBe(200);
    // unit-1 moves from anna to bob
    await createSet("anna", ["unit-3"], "coder_set");
    await createSet("bob", ["unit-2", "unit-1"], "coder_set");
    await deployDrafts();
    expect((await anna.call(`/loop/loop_1/units/${unit1!.id}`)).status).toBe(200);
    expect((await anna.submit(unit1!.id, sentiment("negative"))).status).toBe(200);
    // It stays in anna's progress, next to her new unit
    expect((await anna.session()).progress[0]).toMatchObject({ doneUnitIds: [unit1!.id], totalUnits: 2, openUnits: 1 });
    const bob = await signedInCoder("bob");
    const bobs = (await bob.batch(10)).map((u) => u.externalId);
    expect(bobs).toContain("unit-1");
  });

  it("an email coder asking for a new session continues their own", async () => {
    await addCoders([{ name: "anna", email: "a@example.org" }]);
    await createSet("anna", ["unit-1"], "coder_set");
    await redeploy({}, [teamSession()]);
    const [{ secret }] = (await links()).filter((l) => !l.retiredAt);
    await signIn("a", "a@example.org");
    const first = (await (await send("a", "/session", {}, { "x-link-secret": secret })).json()) as SessionResponse;
    const again = (await (
      await send("a", "/session", {}, { "x-link-secret": secret, "x-new-session": "1" })
    ).json()) as SessionResponse;
    expect(again.sessionId).toBe(first.sessionId);
  });
});

describe("loop parts and the overlap", () => {
  const coders = teamSession();
  /** The units coder `name` gets, finishing each: the coder of that name (signed in), else a coder who joins by the link. */
  const order = async (name: string) => {
    const c = name in (await coderIds()) ? await signedInCoder(name) : coder(name, await studyLink());
    const seen: string[] = [];
    for (let u = await c.next(); u; u = await c.next()) {
      seen.push(u.externalId);
      await c.submit(u.id, sentiment("positive"));
    }
    return seen;
  };

  it("hands out the overlap before, after or spread through the coder's own units, or not at all", async () => {
    // Coders with the same units, one for each way
    for (const name of ["first", "last", "none", "plain", "special"])
      await createSet(name, ["unit-1", "unit-2"], "coder_set");
    await createSet("overlap", ["unit-2", "unit-3"], "test_set");
    await redeploy({ units: { overlap: "before" } }, [coders]);
    // unit-2 is overlap, not own: once, as overlap
    expect(await order("first")).toEqual(["unit-2", "unit-3", "unit-1"]);
    await redeploy({ units: { overlap: "after" } }, [coders]);
    expect(await order("last")).toEqual(["unit-1", "unit-2", "unit-3"]);
    // Ignored: no overlap units at all
    await redeploy({ units: { overlap: "ignore" } }, [coders]);
    expect(await order("none")).toEqual(["unit-1"]);
    // Spread (the default): all of them, the own unit among them
    await redeploy({ units: {} }, [coders]);
    expect((await order("plain")).sort()).toEqual(["unit-1", "unit-2", "unit-3"]);
    // Without the coder's own units: only the test units
    await redeploy({ units: { coding: false, overlap: "before" } }, [coders]);
    expect(await order("special")).toEqual(["unit-2", "unit-3"]);
  });

  it("overlap units of coders who join by the link: the queue divides the rest, every coder gets the overlap", async () => {
    await createSet("overlap", ["unit-3"], "test_set");
    await redeploy({ units: { overlap: "after" } }, [crowdSession({ codersPerUnit: { min: 1, max: 1 } })]);
    const first = await order("first-coder");
    expect([...first.slice(0, 2)].sort()).toEqual(["unit-1", "unit-2"]);
    expect(first[2]).toBe("unit-3");
    // The queue is done; the overlap is everyone's
    expect(await order("second-coder")).toEqual(["unit-3"]);
  });

  it("show one part of the study: the units with it in part_set; test units without a part in every part", async () => {
    const { data } = await draftUnit((await unitByExternalId("unit-1")).id);
    const more = ["unit-4", "unit-5", "unit-6"].map((externalId) => ({ externalId, data }));
    const upload = await server.request("/api/study/1/units", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ units: more }),
    });
    expect(upload.status, await upload.clone().text()).toBe(201);
    await createSet("pre", ["unit-1", "unit-4"], "part_set");
    await createSet("post", ["unit-2", "unit-3", "unit-5"], "part_set");
    // unit-4 is a pre overlap unit; unit-5 a post one, unit-6 an overlap unit of every part
    await createSet("overlap", ["unit-4", "unit-5", "unit-6"], "test_set");
    await redeploy({ units: { part: "post", overlap: "after" } });
    expect(await order("post")).toEqual(["unit-2", "unit-3", "unit-5", "unit-6"]);
    await redeploy({ units: { part: "pre", overlap: "after" } });
    expect(await order("pre")).toEqual(["unit-1", "unit-4", "unit-6"]);
    // Without a part: every coding unit
    await redeploy({ units: { overlap: "ignore" } });
    expect((await order("all")).sort()).toEqual(["unit-1", "unit-2", "unit-3"]);
  });

  it("in the order of the first ordered set: the part's, then the coder set's, else the units' order", async () => {
    await createSet("anna", ["unit-3", "unit-1", "unit-2"], "coder_set", true);
    await createSet("bob", ["unit-3", "unit-1", "unit-2"], "coder_set", true);
    await createSet("cleo", ["unit-3", "unit-1", "unit-2"], "coder_set");
    await createSet("ordered", ["unit-2", "unit-3", "unit-1"], "part_set", true);
    await createSet("plain", ["unit-2", "unit-3", "unit-1"], "part_set");
    await redeploy({ units: { part: "ordered" } }, [coders]);
    expect(await order("anna")).toEqual(["unit-2", "unit-3", "unit-1"]);
    await redeploy({ units: { part: "plain" } }, [coders]);
    expect(await order("bob")).toEqual(["unit-3", "unit-1", "unit-2"]);
    expect(await order("cleo")).toEqual(["unit-1", "unit-2", "unit-3"]);
  });

  it("a part's order comes before a group's", async () => {
    await createSet("g", ["unit-3", "unit-2", "unit-1"], "condition", true);
    await createSet("ordered", ["unit-2", "unit-3", "unit-1"], "part_set", true);
    await redeploy({ units: {} }, [crowdSession()]);
    expect(await order("first")).toEqual(["unit-3", "unit-2", "unit-1"]);
    await redeploy({ units: { part: "ordered" } }, [crowdSession()]);
    expect(await order("second")).toEqual(["unit-2", "unit-3", "unit-1"]);
  });
});

describe("routing by session values", () => {
  it("a coder's group stays across restarts; the balance counts are in the database", async () => {
    await createSet("s1", ["unit-1"], "condition");
    await createSet("s2", ["unit-2", "unit-3"], "condition");
    await redeploy({}, []);
    useServer(restart({ random: () => 0 }));
    const carol = coder("carol");
    const first = await carol.next();
    expect(first!.externalId).toBe("unit-1");
    // even after a restart, carol has the same units
    useServer(restart({ random: () => 0 }));
    const again = coder("carol", null);
    expect((await again.next())!.id).toBe(first!.id);
    // balanced across a restart: dave gets the other group
    const dave = coder("dave");
    expect((await dave.next())!.externalId).toBe("unit-2");
    expect((await dave.session()).session["groups.condition"]).toBe("s2");
  });

  it("a coder's units follow the session when the loop moves or its settings change; what they coded stays theirs", async () => {
    await createSet("s1", ["unit-1", "unit-3"], "condition");
    await createSet("s2", ["unit-2"], "condition");
    await redeploy({}, []);
    useServer(restart({ random: () => 0 }));
    const b = coder("b");
    const coded = (await b.next())!;
    expect(coded.externalId).toBe("unit-1");
    expect((await b.submit(coded.id, sentiment("positive"))).status).toBe(200);
    // Another loop in front: this one is loop 2 now, and has another label
    const warmUp = { type: "question", name: "warm_up", variable: { type: "confirm", question: "?" } };
    const before = {
      type: "unit_loop",
      id: "loop_1",
      label: "warm-up",
      children: [{ type: "layout", template: "" }, warmUp],
    };
    await redeploy({ label: "renamed" }, [before]);
    expect((await b.next("loop_2"))!.externalId).toBe("unit-3");
    // A part that leaves out what b coded: b can still go back to it and change the answer
    await createSet("late", ["unit-3"], "part_set");
    await redeploy({ units: { part: "late" } }, []);
    expect((await b.call(`/loop/loop_1/units/${coded.id}`)).status).toBe(200);
    expect((await b.submit(coded.id, sentiment("negative"))).status).toBe(200);
    expect((await b.next())!.externalId).toBe("unit-3");
  });
});

describe("columns with a role", () => {
  const draftFields = async () => {
    const [{ units }] = await query<{ units: { fields: { name: string; type: string }[] } }>(
      db,
      "SELECT units FROM design_versions WHERE study_id = 1 ORDER BY id DESC LIMIT 1",
    );
    return units.fields;
  };

  it("are unit fields of their type in the draft design: made with their sets, gone with them; never in uploads", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await createSet("check", ["unit-2"], "test_set");
    expect(await draftFields()).toContainEqual({ name: "coder_set", type: "set" });
    expect(await draftFields()).toContainEqual({ name: "test_set", type: "test_set" });
    // An upload doesn't give set columns as data
    const { data } = await draftUnit((await unitByExternalId("unit-1")).id);
    const upload = await server.request("/api/study/1/units", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ units: [{ externalId: "unit-x", data: { ...data, coder_set: "bob" } }] }),
    });
    expect(upload.status).toBe(400);
    expect(await upload.json()).toMatchObject({ error: expect.stringContaining("is stored as sets") });
    // Not while the team's units are assigned by it
    await setDistribution({ mode: "divided", divide: {} });
    expect(
      (await server.request("/api/study/1/sets/coder_set", { method: "DELETE", headers: adminHeaders })).status,
    ).toBe(204);
    expect((await draftFields()).map((f) => f.name)).not.toContain("coder_set");
  });
});

describe("a crowd's link", () => {
  it("is one link, which takes at most the study's most coders", async () => {
    await redeploy({}, [crowdSession(undefined, { maxCoders: 1 })]);
    const active = (await links()).filter((l) => !l.retiredAt);
    expect(active).toHaveLength(1);
    expect((await send("ann", "/session", {}, { "x-link-secret": active[0]!.secret })).status).toBe(200);
    const full = await send("bo", "/session", {}, { "x-link-secret": active[0]!.secret });
    expect(full.status).toBe(403);
    expect(await full.json()).toMatchObject({ code: "study_full" });
  });
});
