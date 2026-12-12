import { describe, expect, it } from "vitest";
import { deployIssueText, type DeployIssue } from "@annotinder/contracts";
import { sql } from "drizzle-orm";

import {
  adminHeaders,
  db,
  server,
  unitByExternalId,
  sentimentQuestion,
  draftUnit,
  createSet,
  addCoders,
  sessionItem,
  joinByLink,
  joinSignedIn,
  designFor,
  withDistribution,
  setDistribution,
  coderIds,
} from "./coderHarness.js";

describe("deploy checks of the columns with a role", () => {
  const loop = (units: object, label = "main") => ({
    type: "unit_loop",
    // A second loop in a design is called b
    id: label === "b" ? "loop_2" : "loop_1",
    label,
    units,
    children: [
      { type: "layout", template: "" },
      { ...sentimentQuestion, name: `sentiment_${label}` },
    ],
  });
  /** The last deploy's issues, as sent. */
  let issues: DeployIssue[] = [];
  /** Deploys these items (no other loop); the warnings, or the error, as text. */
  const deploy = async (items: object[]) => {
    const { items: plain, distribution } = withDistribution(items);
    const { join, ...split } = await designFor(plain);
    await setDistribution(distribution ?? { mode: join.signIn ? "own" : "all" });
    const design = await server.request("/api/study/1/design", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify(split),
    });
    expect(design.status, await design.clone().text()).toBe(201);
    const { id } = (await design.json()) as { id: number };
    const res = await server.request("/api/study/1/deployment", {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ designVersionId: id, units: true }),
    });
    const body = (await res.json()) as { error?: string; warnings?: DeployIssue[]; deployIssues?: DeployIssue[] };
    issues = (res.status === 200 ? body.warnings : body.deployIssues) ?? [];
    return res.status === 200 ? issues.map(deployIssueText) : { error: body.error };
  };

  it("warn about parts no loop shows, loop parts no unit has, and units no loop gives anyone", async () => {
    await createSet("pre", ["unit-1"], "part_set");
    await createSet("post", ["unit-2"], "part_set");
    expect(await deploy([loop({ part: "pre" }, "a"), loop({ part: "later" }, "b")])).toEqual([
      "Unit questions 'b' show part 'later', but no unit has it in part_set: they get no units.",
      "Part 'post' isn't shown by any unit questions.",
      // unit-2 (post) and unit-3 (no part)
      "2 units are in no part set unit questions show and aren't test units: no coder gets them.",
    ]);
    // A loop without a part shows every part
    expect(await deploy([loop({ part: "pre" }, "a"), loop({}, "b")])).toEqual([]);
    // A test unit needs no part
    await createSet("post", ["unit-2", "unit-3"], "part_set");
    await createSet("overlap", ["unit-3"], "test_set");
    expect(await deploy([loop({ part: "pre" }, "a"), loop({ part: "post" }, "b")])).toEqual([]);
  });

  it("warn about units in no coder set; an experiment that selects units needs condition_set", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await createSet("overlap", ["unit-2"], "test_set");
    expect(await deploy([joinSignedIn(), loop({})])).toEqual([
      "1 unit is in no coder set and isn't a test unit: no coder gets it.",
    ]);
    const experiment = {
      type: "experiment",
      name: "framing",
      variable: { type: "experiment", draw: "balanced", selectsUnits: true },
    };
    expect(await deploy([joinByLink(), experiment, loop({})])).toEqual({
      error:
        "Random groups 'framing' select units by condition_set, but the units have no condition_set column yet: make one.",
    });
    await createSet("a", ["unit-1"], "condition_set");
    expect(await deploy([joinByLink(), experiment, loop({})])).toEqual([
      "1 unit is in no condition set and isn't a test unit: no coder gets it.",
    ]);
    const listed = { ...experiment, variable: { ...experiment.variable, options: [{ value: "a" }, { value: "b" }] } };
    expect(await deploy([joinByLink(), listed, loop({})])).toEqual([
      "Random groups 'framing': condition_set has no units for 'b': coders in that group get no units.",
      "1 unit is in no condition set and isn't a test unit: no coder gets it.",
    ]);
  });

  it("warn about a return link with the participant id while the link carries none", async () => {
    const end = { redirectUrl: "https://panel.example/done?id=$session.participant_id" };
    const warnings = await deploy([sessionItem({ join: { signIn: false }, end }), loop({})]);
    expect(issues).toEqual([{ code: "participant_id_unset", severity: "warning", params: {} }]);
    expect(warnings).toEqual([expect.stringContaining("participant id")]);
    const withParam = { signIn: false, participantParam: { param: "pid" } };
    expect(await deploy([sessionItem({ join: withParam, end }), loop({})])).toEqual([]);
  });

  it("coders with units need an email address to sign in with", async () => {
    await addCoders(["anna", { name: "bob", email: "bob@uni.nl" }, "carl"]);
    await createSet("anna", ["unit-1", "unit-2"], "coder_set");
    await createSet("bob", ["unit-3"], "coder_set");
    // Coders made before an address was required: anna and carl have none
    await db.execute(sql`UPDATE coders SET email = NULL WHERE name IN ('anna', 'carl')`);
    // carl has no units: he isn't asked for one
    const ids = await coderIds();
    expect(await deploy([joinSignedIn(), loop({})])).toEqual({
      error: "Coders sign in with their email address, but 1 coder has none. Give them an email address (Coders).",
    });
    // By their coder id, never their name or address
    expect(issues).toEqual([
      { code: "coders_without_email", severity: "error", params: { count: 1 }, coders: [ids["anna"]] },
    ]);
  });

  it("warn about checked test units without them or without right answers", async () => {
    const { data: base } = await draftUnit((await unitByExternalId("unit-1")).id);
    // The design has the question before its answer column is uploaded
    await deploy([loop({})]);
    const upload = await server.request("/api/study/1/units", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ units: [{ externalId: "g1", data: { ...base, answer_sentiment_main: "nope|neutral" } }] }),
    });
    expect(upload.status, await upload.clone().text()).toBe(201);
    const checked = loop({ gold: "after", goldCheck: { questions: ["sentiment_main"] } });
    expect(await deploy([checked])).toEqual([
      "Unit questions 'main': they check gold units, but there are none (test_set 'gold').",
    ]);
    await createSet("gold", ["unit-1", "g1"], "test_set");
    expect(await deploy([checked])).toEqual([
      "Unit questions 'main': 1 unit has an answer in answer_sentiment_main that doesn't fit 'sentiment_main': it can never be right.",
      "Unit questions 'main': 1 gold unit has no right answer for 'sentiment_main' in column answer_sentiment_main: they aren't checked.",
    ]);
    // The units by their database id, not the researcher's id or the answer
    expect(issues.map((i) => i.units)).toEqual([
      [(await unitByExternalId("g1")).id],
      [(await unitByExternalId("unit-1")).id],
    ]);
    expect(JSON.stringify(issues)).not.toMatch(/g1|unit-1|nope/);
  });
});
