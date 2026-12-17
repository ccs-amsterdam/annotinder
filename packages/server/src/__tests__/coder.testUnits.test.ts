import { describe, expect, it } from "vitest";
import type { CoderProgress } from "@annotinder/contracts";
import { query } from "./testDb.js";
import {
  adminHeaders,
  db,
  server,
  signedInCoder,
  coder,
  sentiment,
  unitByExternalId,
  redeploy,
  draftUnit,
  createSet,
  listOf,
  crowdSession,
  teamSession,
} from "./coderHarness.js";

describe("practice and check units", () => {
  it("practice units come first, with their checks; check units are checked silently, and health running out ends the session", async () => {
    const { data: base } = await draftUnit((await unitByExternalId("unit-1")).id);
    const upload = await server.request("/api/study/1/units", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        units: [
          {
            externalId: "p1",
            data: {
              ...base,
              right: "negative",
              why: "It reports a disaster.",
            },
          },
          {
            externalId: "g1",
            data: { ...base, right: "neutral", why: null },
          },
          {
            externalId: "g2",
            data: { ...base, right: "neutral", why: null },
          },
        ],
      }),
    });
    expect(upload.status, await upload.clone().text()).toBe(201);
    // Test units without a part are in the loop's part too
    await createSet("s1", ["unit-1"], "part_set");
    await createSet("practice", ["p1"], "test_set");
    await createSet("check", ["g1", "g2"], "test_set");
    await server.request("/api/study/1", {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ name: "Demo study", redirectUrls: { panel: "https://panel.example.org/screenout" } }),
    });
    await redeploy(
      {
        units: {
          part: "s1",
          practice: "before",
          practiceAnswers: { questions: [{ question: "sentiment", answer: "right", message: "$unit.why" }] },
          check: "after",
          checkAnswers: {
            questions: [{ question: "sentiment", answer: "right" }],
            health: { start: 2, wrong: -1, message: "Thank you", redirectSetting: "panel" },
          },
        },
      },
      [crowdSession()],
    );
    const c = coder("trainee");
    const submit = async (unitId: number, code: string) => {
      const res = await c.submit(unitId, sentiment(code));
      expect(res.status).toBe(200);
      return res.json();
    };
    // The practice unit first, marked as such, with the fields its message uses; its answer column is never served
    const practice = (await c.next())!;
    expect(practice.externalId).toBe("p1");
    expect(practice.data).toMatchObject({ test_set: "practice", why: "It reports a disaster." });
    expect(practice.data).not.toHaveProperty("right");
    // Its checks come along, for the browser (retry by default); the server doesn't check practice
    expect(practice.practice).toEqual({
      retry: true,
      questions: { sentiment: { key: "negative", message: "$unit.why" } },
    });
    expect(await submit(practice.id, "negative")).toEqual({});
    // Then their own unit, then the check units: nothing tells them they are check units
    const own = (await c.next())!;
    expect(own.externalId).toBe("unit-1");
    expect(own.data).not.toHaveProperty("test_set");
    expect(await submit(own.id, "positive")).toEqual({});
    const g1 = (await c.next())!;
    expect(g1.data).not.toHaveProperty("right");
    expect(g1.data).not.toHaveProperty("test_set");
    expect(await submit(g1.id, "positive")).toEqual({}); // wrong: health 1
    const g2 = (await c.next())!;
    // Wrong again: health 0, and the session ends with the check's end (the panel's link filled in)
    const checkEnd = { message: "Thank you", redirectUrl: "https://panel.example.org/screenout" };
    expect(await submit(g2.id, "positive")).toEqual({ checkEnd });
    const after = await c.session();
    expect(after.ended).toMatchObject({ check: "loop_1", unit: { loop: "loop_1", id: g2.id }, outcome: "screenout" });
    expect(after).toMatchObject({ checkEnd, access: "screened_out" });
    // Each answer says what its unit was to the coder then
    const kinds = async () => {
      const page = await server.request("/api/study/1/annotations", { headers: adminHeaders });
      const rows = ((await page.json()) as { annotations: { externalId: string; unitKind: string }[] }).annotations;
      return Object.fromEntries(rows.map((a) => [a.externalId, a.unitKind]));
    };
    const served = { p1: "practice", "unit-1": "none", g1: "check", g2: "check" };
    expect(await kinds()).toMatchObject(served);
    // Answers without a record of the unit handed out (from before it was kept): the unit's test set now
    await query(db, "DELETE FROM unit_serves");
    expect(await kinds()).toMatchObject(served);
    // The Coders page (Sessions) counts the test units each coder finished
    const coders = (await listOf("sessions")) as {
      ended: unknown;
      testUnits: object;
    }[];
    expect(coders.find((x) => x.ended)?.testUnits).toEqual({
      practice: { done: 1, total: 1 },
      check: { done: 2, total: 2 },
    });

    // A design that uses `$unit.test_set` gets it with every unit (null for a coding unit)
    await redeploy(
      { units: { part: "s1", practice: "before", check: "after" }, layout: { template: "$unit.test_set" } },
      [crowdSession()],
    );
    const d = coder("designer");
    const types: unknown[] = [];
    for (let unit = await d.next(); unit; unit = await d.next()) {
      types.push(unit.data.test_set);
      expect((await d.submit(unit.id, sentiment("neutral"))).status).toBe(200);
    }
    expect(types).toEqual(["practice", null, "check", "check"]);
  });
});

describe("test units per coder", () => {
  it("count the practice, check and overlap units the coder finished", async () => {
    const { data: base } = await draftUnit((await unitByExternalId("unit-1")).id);
    const upload = await server.request("/api/study/1/units", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        units: ["g1"].map((externalId) => ({ externalId, data: { ...base, right: "neutral" } })),
      }),
    });
    expect(upload.status, await upload.clone().text()).toBe(201);
    await createSet("s1", ["unit-1"], "coder_set");
    await createSet("s2", ["unit-1"], "coder_set");
    await createSet("overlap", ["unit-2"], "test_set");
    await createSet("check", ["g1"], "test_set");
    const checkAnswers = { questions: [{ question: "sentiment", answer: "right" }] };
    await redeploy({ units: { overlap: "after", check: "after", checkAnswers } }, [teamSession()]);
    const c = await signedInCoder("s1");
    const seen: string[] = [];
    for (let unit = await c.next(); unit; unit = await c.next()) {
      seen.push(unit.externalId);
      expect((await c.submit(unit.id, sentiment("positive"))).status).toBe(200);
    }
    expect(seen).toEqual(["unit-1", "unit-2", "g1"]);
    // A coder who never asked for units: not routed, so no test units yet
    await (await signedInCoder("s2")).session();
    const coders = (await listOf("sessions")) as CoderProgress[];
    const routed = coders.find((x) => x.finished.some((f) => f.title === "main_loop" && f.units === 3))!;
    expect(routed.testUnits).toEqual({ overlap: { done: 1, total: 1 }, check: { done: 1, total: 1 } });
    expect(coders.filter((x) => x.id !== routed.id).map((x) => x.testUnits)).toEqual([{}]);
  });
});
