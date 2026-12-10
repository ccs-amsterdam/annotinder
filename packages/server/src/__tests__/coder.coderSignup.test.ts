import { describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { CoderSet, CoderSignup, SessionResponse } from "@annotinder/contracts";
import {
  adminHeaders,
  addCoders,
  coder,
  codersInvite,
  coderId,
  codersWithDetails,
  createSet,
  db,
  expert,
  redeploy,
  sentiment,
  server,
  signIn,
  studyLink,
  unitByExternalId,
} from "./coderHarness.js";

// Expert coders who sign themselves up, and coder sets handed out as coders
// come (docs/plans/coders-and-distribution.md §4.6).

async function setSignup(signup: Partial<CoderSignup>): Promise<void> {
  const study = (await (await server.request("/api/study/1", { headers: adminHeaders })).json()) as {
    name: string;
    coderSignup: CoderSignup;
  };
  const res = await server.request("/api/study/1", {
    method: "PUT",
    headers: adminHeaders,
    body: JSON.stringify({ name: study.name, coderSignup: { ...study.coderSignup, ...signup } }),
  });
  expect(res.status, await res.clone().text()).toBe(200);
}

/** Adds these sets of coder_set without a coder (by the units' external ids) to the draft's. */
async function freeSets(sets: Record<string, string[]>): Promise<void> {
  const groups = (await (await server.request("/api/study/1/sets", { headers: adminHeaders })).json()) as {
    name: string;
    sets: { name: string; unitIds: number[] }[];
  }[];
  const kept = groups.find((g) => g.name === "coder_set")?.sets ?? [];
  const added = await Promise.all(
    Object.entries(sets).map(async ([name, ids]) => ({
      name,
      unitIds: await Promise.all(ids.map(async (e) => (await unitByExternalId(e)).id)),
    })),
  );
  const res = await server.request("/api/study/1/sets/coder_set", {
    method: "PUT",
    headers: adminHeaders,
    body: JSON.stringify({ sets: [...kept.map((k) => ({ name: k.name, unitIds: k.unitIds })), ...added] }),
  });
  expect(res.status, await res.clone().text()).toBe(200);
}

async function coderSets(): Promise<CoderSet[]> {
  return (await (await server.request("/api/study/1/coder-sets", { headers: adminHeaders })).json()) as CoderSet[];
}

/** A coder who signs in with this address on the study's link. */
async function newcomer(email: string) {
  await signIn(email, email);
  return coder(email, await studyLink());
}

/** The units a coder gets, finishing each. */
async function code(c: ReturnType<typeof coder>): Promise<string[]> {
  const seen: string[] = [];
  for (let u = await c.next(); u; u = await c.next()) {
    seen.push(u.externalId);
    await c.submit(u.id, sentiment("positive"));
  }
  return seen;
}

const errorOf = async (res: Response) => ({ status: res.status, ...((await res.json()) as { code?: string }) });

describe("coder sign-up and sets handed out", () => {
  const coders = codersInvite();

  it("anyone of the domain signs up and gets the next set, up to the maximum", async () => {
    await freeSets({ set02: ["unit-2"], set01: ["unit-1"] });
    await setSignup({ open: true, emailDomain: "uni.nl", maxCoders: 1 });
    await redeploy({}, [coders]);

    const kim = await newcomer("kim@dept.uni.nl");
    await db.execute(sql`UPDATE users SET name = 'Kim Jansen' WHERE email = 'kim@dept.uni.nl'`);
    expect((await kim.call("/session")).status).toBe(200);
    // Named after their login
    expect((await codersWithDetails()).map((c) => [c.name, c.email])).toEqual([["Kim Jansen", "kim@dept.uni.nl"]]);
    expect(await code(kim)).toEqual(["unit-1"]);
    const sets = await coderSets();
    expect(sets.find((s) => s.name === "set01")?.coder).toBeTruthy();
    expect(sets.find((s) => s.name === "set02")?.coder).toBeNull();

    expect(await errorOf(await (await newcomer("x@other.org")).call("/session"))).toMatchObject({
      status: 403,
      code: "email_not_allowed",
    });
    expect(await errorOf(await (await newcomer("sam@uni.nl")).call("/session"))).toMatchObject({
      status: 403,
      code: "study_full",
    });
  });

  it("a coder without a set gets none when the last one is taken", async () => {
    await freeSets({ set01: ["unit-1"] });
    await setSignup({ open: true });
    await redeploy({}, [coders]);
    expect((await (await newcomer("a@example.org")).call("/session")).status).toBe(200);
    // Without a name at the login: their address
    expect((await codersWithDetails()).map((c) => c.name)).toEqual(["a@example.org"]);
    expect(await errorOf(await (await newcomer("b@example.org")).call("/session"))).toMatchObject({
      status: 403,
      code: "study_full",
    });
  });

  it("a coder codes another set on request, until none is left", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await freeSets({ set02: ["unit-3", "unit-2"] });
    await redeploy({}, [coders]);
    const anna = await expert("anna");
    const another = () => anna.call("/sets/next", { method: "POST" });
    // Not offered: the study doesn't hand out sets
    expect((await anna.session()).moreSets).toBeUndefined();
    expect(await errorOf(await another())).toMatchObject({ status: 409, code: "no_set_left" });

    await setSignup({ moreSets: true });
    expect(await code(anna)).toEqual(["unit-1"]);
    await anna.call("/end", { method: "POST", body: JSON.stringify({}) });
    expect((await anna.session()).moreSets).toBe(true);
    const res = await another();
    expect(res.status, await res.clone().text()).toBe(200);
    expect(await res.json()).toEqual({ set: "set02", units: 2 });
    const session = (await anna.session()) as SessionResponse;
    expect(session.ended).toBeNull();
    expect(session.newUnits).toBeNull();
    expect(session.moreSets).toBeUndefined();
    expect(await code(anna)).toEqual(["unit-2", "unit-3"]);
    expect(await errorOf(await another())).toMatchObject({ status: 409, code: "no_set_left" });
  });

  it("an expert coder without a set gets one when they start", async () => {
    await addCoders([{ name: "bob", email: "bob@example.org" }]);
    await freeSets({ set01: ["unit-1"] });
    await setSignup({ moreSets: true });
    await redeploy({}, [coders]);
    expect(await code(await expert("bob"))).toEqual(["unit-1"]);
    expect((await coderSets())[0]?.coder).toBe(await coderId("bob"));
  });

  it("a set its coder didn't start comes back after the idle hours, when the study gives sets back", async () => {
    await addCoders([{ name: "bob", email: "bob@example.org" }]);
    await freeSets({ set01: ["unit-1"] });
    await setSignup({ open: true });
    await redeploy({}, [coders]);
    await server.request("/api/study/1/coder-sets/set01", {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ coder: await coderId("bob") }),
    });
    const kim = await newcomer("kim@example.org");
    expect((await kim.call("/session")).status).toBe(403);

    await db.execute(sql`UPDATE coder_set_owners SET assigned = now() - interval '3 hours'`);
    // Off by default: the set stays bob's
    expect((await (await newcomer("kai@example.org")).call("/session")).status).toBe(403);
    await setSignup({ idleHours: 2 });
    const lee = await newcomer("lee@example.org");
    expect((await lee.call("/session")).status).toBe(200);
    expect(await code(lee)).toEqual(["unit-1"]);
  });
});
