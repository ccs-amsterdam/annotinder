import { expect, test } from "./fixtures";
import type { DesignVersion, StudyResponse } from "@annotinder/contracts";
import { api, deployDesign, list } from "./helpers";

// The design editor, step by step as "Your first study" (help) describes it.

test("writing a design in the editor, as the help describes it, and saving it", async ({ page, request }) => {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Editor test" });
  await api(request, "POST", `/study/${study.id}/units`, {
    units: [{ externalId: "a1", data: { headline: "Storm hits the coast", text: "Heavy rain." } }],
  });
  await page.goto("/research");
  await page.getByText("Editor test").click();
  await page.getByRole("button", { name: "Questions", exact: true }).click();

  // A unit block
  // (Form labels aren't tied to their fields yet: placeholders find them.)
  await page.getByRole("button", { name: "Add a block", exact: true }).click();
  await page.getByRole("button", { name: /^Unit block/ }).click();
  // A new loop asks first how a unit is shown: its layout form, in a dialog
  const layoutDialog = page.getByRole("dialog", { name: "How coders see a unit" });
  await expect(layoutDialog).toBeVisible();
  await layoutDialog.getByRole("button", { name: "Done" }).click();
  await page
    .getByRole("button", { name: /^Unit block/ })
    .first()
    .click();
  await page.getByPlaceholder("e.g. News items").fill("News articles");
  // A new loop hands out all the session's units, once: nothing to specify
  await expect(page.getByText("to specify")).toHaveCount(0);

  // A new loop starts with its layout (the first item in it)
  await expect(page.getByRole("button", { name: /^How the unit looks/ })).toBeVisible();
  // The first question, after the layout: the layout row's "+" (one place: in the block), then what
  // (the session parameters are above the tree, not a row: the block is the first row)
  await page.getByRole("button", { name: "Add an item below" }).nth(1).click();
  await page
    .getByRole("button", { name: /^Annotation question/ })
    .first()
    .click();
  await page.getByPlaceholder("e.g. sentiment, age").fill("topic");
  // A new question has no answer type yet: the form starts with the answer types as cards
  await expect(page.getByText("Choose an answer type")).toBeVisible();
  await page.getByRole("option", { name: /^Categories/ }).click();
  await expect(page.getByRole("button", { name: "Change type" })).toBeVisible();
  await page.getByPlaceholder(/The question coders see/).fill("What is this article mainly about?");

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect
    .poll(async () => (await list<DesignVersion>(request, `/study/${study.id}/design`)).length, {
      timeout: 10_000,
    })
    .toBe(1);
  const [saved] = await list<{ id: number }>(request, `/study/${study.id}/design`);
  const { items } = await api<DesignVersion>(request, "GET", `/study/${study.id}/design/${saved.id}`);
  expect(items).toMatchObject([
    {
      type: "unit_loop",
      id: "loop_1",
      label: "News articles",
      children: [
        { type: "layout", template: "" },
        { name: "topic", variable: { type: "nominal", question: "What is this article mainly about?" } },
      ],
    },
  ]);
});

test("Random groups: balanced, each group with the units of its condition set", async ({ page, request }) => {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Conditions in the editor" });
  const units = await api<{ id: number; externalId: string }[]>(request, "POST", `/study/${study.id}/units`, {
    units: [
      { externalId: "u1", data: { text: "One" } },
      { externalId: "u2", data: { text: "Two" } },
    ],
  });
  await api(request, "PUT", `/study/${study.id}/sets/condition_set`, {
    sets: [
      { name: "control", unitIds: [units[0].id] },
      { name: "experiment", unitIds: [units[1].id] },
    ],
  });
  await page.goto("/research");
  await page.getByText("Conditions in the editor").click();
  await page.getByRole("button", { name: "Questions", exact: true }).click();

  // Random groups in a coder block: the empty block's + adds in it
  await page.getByRole("button", { name: "Add a block", exact: true }).click();
  await page.getByRole("button", { name: /^Coder block/ }).click();
  const block = page
    .locator("div.group")
    .filter({ hasText: /^Coder block/ })
    .first();
  await block.hover();
  await block.getByRole("button", { name: "Add an item below" }).click();
  await page.getByRole("button", { name: /^Random groups/ }).click();
  await page.getByPlaceholder("e.g. sentiment, age").fill("framing");
  await expect(page.getByText("never shown to the coder")).toBeVisible();
  await page.getByLabel("Assigned").selectOption("balanced");
  // A group per condition set, each linked to its units
  await page.getByRole("button", { name: "Add groups from the condition sets" }).click();
  await expect(page.getByLabel("Units of condition 1")).toHaveValue("control");
  await expect(page.getByLabel("Units of condition 2")).toHaveValue("experiment");
  // A set linked once isn't offered to another group
  await page.getByRole("button", { name: "Add a condition" }).click();
  await expect(page.getByLabel("Units of condition 3").getByRole("option")).toHaveText(["No units of its own"]);
  await page.getByRole("button", { name: "Remove condition 3" }).click();

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect
    .poll(async () => (await list<DesignVersion>(request, `/study/${study.id}/design`)).length, {
      timeout: 10_000,
    })
    .toBe(1);
  const [saved] = await list<{ id: number }>(request, `/study/${study.id}/design`);
  const { items } = await api<DesignVersion>(request, "GET", `/study/${study.id}/design/${saved.id}`);
  expect(items).toMatchObject([
    { type: "coder_block", children: [{ type: "experiment", name: "framing", variable: { draw: "balanced" } }] },
  ]);
  const [framing] = (items[0] as { children: { variable: { options: { units?: string }[] } }[] }).children;
  expect(framing.variable.options.filter((o) => o.units)).toEqual([
    { value: "control", units: "control" },
    { value: "experiment", units: "experiment" },
  ]);
});

test("branches: a label and a condition, else items; blocks at the top level; the study's end", async ({
  page,
  request,
}) => {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Branches test" });
  await page.goto(`/research/studies/${study.id}/design`);

  // A coder block with a question; "Add a block" offers only the two kinds of block
  await page.getByRole("button", { name: "Add a block", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Survey question/ })).toHaveCount(0);
  await page.getByRole("button", { name: /^Coder block/ }).click();
  const block = page
    .locator("div.group")
    .filter({ hasText: /^Coder block/ })
    .first();
  await block.hover();
  await block.getByRole("button", { name: "Add an item below" }).click();
  await page.getByRole("button", { name: /^Survey question/ }).click();
  await page.getByPlaceholder("e.g. sentiment, age").fill("age");

  // A unit block after it, before the study has units: its form says so (a new unit block
  // opens on its layout; its row opens its form)
  await page.getByRole("button", { name: "Add a block", exact: true }).click();
  await page.getByRole("button", { name: /^Unit block/ }).click();
  await page.getByRole("button", { name: /^Unit block/ }).click();
  await expect(page.getByText("No units yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add them on the Units page" })).toBeVisible();

  // A branch after age, in the coder block (a row's + adds below it; one place: straight to the
  // types), with a label and a condition (a new branch's is empty until set)
  const age = page.locator("div.group").filter({ hasText: /^age/ }).first();
  await age.hover();
  await age.getByRole("button", { name: "Add an item below" }).click();
  await page.getByRole("button", { name: /^Only for some coders/ }).click();
  await page.getByPlaceholder("e.g. Screen-out").fill("Adults");
  await page.getByRole("button", { name: "Script", exact: true }).click();
  await page.getByPlaceholder(`$var.topics.has("sports") && $var.age.gte(18)`).fill("true");
  // Else items: the branch's + asks where, its items or otherwise
  const branch = page
    .locator("div.group")
    .filter({ hasText: /^Adults/ })
    .first();
  await branch.hover();
  await branch.getByRole("button", { name: "Add an item below" }).click();
  await expect(page.getByRole("button", { name: "If always", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Otherwise", exact: true }).click();
  await page.getByRole("button", { name: /^Survey question/ }).click();
  await page.getByPlaceholder("e.g. sentiment, age").fill("guardian");
  await expect(page.getByText("otherwise", { exact: true })).toBeVisible();

  // The study's normal end: a button below the tree, with a message
  await page
    .getByRole("button", { name: /At the end/ })
    .last()
    .click();
  await page.getByPlaceholder("Thank you for your time.").fill("Thanks for coding!");

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect
    .poll(async () => (await list<DesignVersion>(request, `/study/${study.id}/design`)).length, {
      timeout: 10_000,
    })
    .toBe(1);
  const [saved] = await list<{ id: number }>(request, `/study/${study.id}/design`);
  const version = await api<DesignVersion>(request, "GET", `/study/${study.id}/design/${saved.id}`);
  expect(version.session).toMatchObject({ end: { message: "Thanks for coding!" } });
  expect(version.items).toMatchObject([
    {
      type: "coder_block",
      children: [
        { type: "question", name: "age" },
        { type: "branch", label: "Adults", condition: { script: "true" }, elseChildren: [{ name: "guardian" }] },
      ],
    },
    { type: "unit_loop", id: "loop_1" },
  ]);
});

test("a deployed answer value stays when its label is edited; a new option's value follows its label", async ({
  page,
  request,
}) => {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Deployed values" });
  const design = await deployDesign(request, study.id, {
    items: [
      {
        type: "question",
        name: "tone",
        variable: { type: "nominal", question: "Tone?", options: [{ value: "positive", label: "Positive" }] },
      },
    ],
  });
  await page.goto(`/research/studies/${study.id}/design`);
  // A study opens with its blocks folded
  await page.getByRole("button", { name: "Open Coder block" }).click();
  await page.getByRole("button", { name: /^tone/ }).click();
  const labels = page.getByPlaceholder("label", { exact: true });
  const values = page.getByPlaceholder("value", { exact: true });
  // Deployed: coders may have answered "positive", so the value stays
  await page.getByPlaceholder("positive", { exact: true }).fill("Very positive");
  await expect(values.first()).toHaveValue("positive");
  // A new option: its value follows its label
  await page.getByRole("button", { name: /Add option/ }).click();
  await labels.last().fill("Neutral tone");
  await expect(values.last()).toHaveValue("neutral_tone");
});

test("an answer option's colour: from the palette, or none", async ({ page, request }) => {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Option colours" });
  await api(request, "POST", `/study/${study.id}/design`, {
    items: [
      {
        type: "question",
        name: "tone",
        variable: { type: "nominal", question: "Tone?", options: [{ value: "positive", label: "Positive" }] },
      },
    ],
  });
  await page.goto(`/research/studies/${study.id}/design`);
  // A study opens with its blocks folded
  await page.getByRole("button", { name: "Open Coder block" }).click();
  await page.getByRole("button", { name: /^tone/ }).click();
  await page.getByRole("button", { name: "Colour of Positive: none" }).click();
  await page.getByRole("button", { name: "seagreen", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Colour of Positive: seagreen" })).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect
    .poll(async () => {
      const [saved] = await list<{ id: number }>(request, `/study/${study.id}/design`);
      const version = await api<DesignVersion>(request, "GET", `/study/${study.id}/design/${saved.id}`);
      return JSON.stringify(version.items);
    })
    .toContain('"color":"seagreen"');
});
