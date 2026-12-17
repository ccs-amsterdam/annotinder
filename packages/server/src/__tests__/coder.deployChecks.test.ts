import { describe, expect, it } from "vitest";
import { defaultDistribution, deployIssueText, type DeployIssue } from "@annotinder/contracts";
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
  crowdSession,
  teamSession,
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
    const { who, ...split } = await designFor(plain);
    await setDistribution(distribution ?? defaultDistribution(who.kind));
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
      "Unit block 'b' shows part 'later', but no unit has it in part_set: it gets no units.",
      "Part 'post' isn't shown by any unit block.",
      // unit-2 (post) and unit-3 (no part)
      "2 units are in no part set a unit block shows and aren't test units: no coder gets them.",
    ]);
    // A loop without a part shows every part
    expect(await deploy([loop({ part: "pre" }, "a"), loop({}, "b")])).toEqual([]);
    // A test unit needs no part
    await createSet("post", ["unit-2", "unit-3"], "part_set");
    await createSet("overlap", ["unit-3"], "test_set");
    expect(await deploy([loop({ part: "pre" }, "a"), loop({ part: "post" }, "b")])).toEqual([]);
  });

  it("warn about units in no coder set", async () => {
    await createSet("anna", ["unit-1"], "coder_set");
    await createSet("overlap", ["unit-2"], "test_set");
    expect(await deploy([teamSession(), loop({})])).toEqual([
      "1 unit is in no coder set and isn't a test unit: no coder gets it.",
    ]);
  });

  it("need the group sets whose groups the design reads, and none in a team", async () => {
    const grouped = { ...loop({}), condition: { script: '$coder.groups.framing.is("a")' } };
    expect(await deploy([crowdSession(), grouped])).toEqual({
      error:
        "The design reads coders' groups in 'framing' ($coder.groups), but the units have no such group set: assign groups on the Coders page, or change the design.",
    });
    expect(issues).toEqual([{ code: "groups_unknown", severity: "error", params: { sets: ["framing"] } }]);
    // unit-2 and unit-3 have no group: they are for every group
    await createSet("a", ["unit-1"], "framing");
    expect(await deploy([crowdSession(), grouped])).toEqual([]);
    expect(await deploy([teamSession(), loop({})])).toEqual({
      error: expect.stringContaining(
        "A team's coders have no groups: delete the group sets 'framing' on the Units page, and take $coder.groups out of the design.",
      ),
    });
  });

  it("refuse coder details from the link in a team, and their use in the design", async () => {
    const urlParams = [{ name: "age", coderDetail: { personalData: true } }];
    expect(await deploy([{ ...crowdSession(), urlParams }, loop({})])).toEqual([]);
    expect(await deploy([{ ...teamSession(), urlParams }, loop({})])).toEqual({
      error: expect.stringContaining("A team's coders have no details from the link: make 'age' design values"),
    });
    expect(issues).toContainEqual({ code: "coder_details_in_team", severity: "error", params: { params: ["age"] } });
    const reads = { ...loop({}), condition: { script: '$session.age == "30"' } };
    expect(await deploy([{ ...crowdSession(), urlParams }, reads])).toEqual({ error: expect.any(String) });
    expect(JSON.stringify(issues)).toContain("URL parameter 'age' is a coder detail");
  });

  it("warn about a return link with the participant id while the link carries none", async () => {
    const end = { redirectUrl: "https://panel.example/done?id=$session.participant_id" };
    const warnings = await deploy([sessionItem({ end }), loop({})]);
    expect(issues).toEqual([{ code: "participant_id_unset", severity: "warning", params: {} }]);
    expect(warnings).toEqual([expect.stringContaining("participant id")]);
    const withParam = crowdSession(undefined, { participantParam: { param: "pid" } });
    expect(await deploy([{ ...withParam, end }, loop({})])).toEqual([]);
  });

  it("warn about a team's coders linked to no login: they code once they used their claim link", async () => {
    await addCoders(["anna", { name: "bob", email: "bob@uni.nl" }, "carl"]);
    await createSet("anna", ["unit-1", "unit-2"], "coder_set");
    await createSet("bob", ["unit-3"], "coder_set");
    // Coders from before an address was required: anna and carl have none, and no login
    await db.execute(sql`UPDATE coders SET email = NULL, user_id = NULL WHERE name IN ('anna', 'carl')`);
    // carl has no units, and can't code either
    const ids = await coderIds();
    expect(await deploy([teamSession(), loop({})])).toEqual([
      "2 coders aren't linked to an account yet: they can code once they've used their claim link (Coders, Copy claim link).",
    ]);
    // By their coder id, never their name or address
    expect(issues).toEqual([
      { code: "coders_without_account", severity: "warning", params: { count: 2 }, coders: [ids["anna"], ids["carl"]] },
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
    const checkAnswers = { questions: [{ question: "sentiment_main", answer: "answer_sentiment_main" }] };
    const checked = loop({ check: "after", checkAnswers });
    expect(await deploy([checked])).toEqual([
      "Unit block 'main': it checks check units, but there are none (test_set 'check').",
    ]);
    await createSet("check", ["unit-1", "g1"], "test_set");
    expect(await deploy([checked])).toEqual([
      "Unit block 'main': 1 unit has an answer in answer_sentiment_main that doesn't fit 'sentiment_main': it can never be right.",
      "Unit block 'main': 1 check unit has no right answer for 'sentiment_main' in column answer_sentiment_main: they aren't checked.",
    ]);
    // The units by their database id, not the researcher's id or the answer
    expect(issues.map((i) => i.units)).toEqual([
      [(await unitByExternalId("g1")).id],
      [(await unitByExternalId("unit-1")).id],
    ]);
    expect(JSON.stringify(issues)).not.toMatch(/g1|unit-1|nope/);
    // A right answer that is also shown goes to coders with every unit
    const shown = {
      ...checked,
      children: [{ type: "layout", template: "$unit.answer_sentiment_main" }, checked.children[1]],
    };
    expect(await deploy([shown])).toContain(
      "The right answers in answer_sentiment_main are also shown or used in the unit blocks: coders get them with every unit. Show another column instead.",
    );
  });

  it("warn about a unit field whose type doesn't fit its use", async () => {
    const typed = {
      ...loop({}),
      children: [
        // A text field of links shows as media
        { type: "layout", template: "$unit.headline::image\n\n$unit.text" },
        {
          ...sentimentQuestion,
          name: "sentiment_main",
          variable: { ...sentimentQuestion.variable, optionsFrom: { from: "$unit.text" } },
        },
      ],
    };
    expect(await deploy([typed])).toEqual([
      "A question takes options from unit field 'text', which is text: options come from a list field. Change its type (Units, Fields) or the design.",
    ]);
    expect(issues[0]).toEqual({
      code: "field_type_unfit",
      severity: "warning",
      params: { field: "text", type: "text", use: "options" },
    });
  });
});
