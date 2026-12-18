import { expect, test } from "./fixtures";
import type { DesignVersion, StudyResponse } from "@annotinder/contracts";
import type { Page } from "@playwright/test";
import { api, deployDesign, list } from "./helpers";

/** Adds an item from a row's menu: its type, where the menu adds (inside a block or a branch, else below). */
async function addFromMenu(page: Page, row: string, type: RegExp) {
  await page.getByRole("button", { name: `Actions for ${row}`, exact: true }).click();
  await page.getByRole("menuitem", { name: type }).first().click();
}

/** Adds a block from the Start row's menu: its kinds are right there (after the last block). */
async function addBlock(page: Page, type: RegExp) {
  await addFromMenu(page, "Start", type);
}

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
  await addBlock(page, /^Unit block/);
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
  // The first question, after the layout: the block's menu, New item inside (at its end), then what
  await addFromMenu(page, "News articles", /^Annotation question/);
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

test("Random groups: balanced, with its groups", async ({ page, request }) => {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Conditions in the editor" });
  await page.goto("/research");
  await page.getByText("Conditions in the editor").click();
  await page.getByRole("button", { name: "Questions", exact: true }).click();

  // Random groups in a coder block: the empty block's menu adds in it
  await addBlock(page, /^Coder block/);
  await addFromMenu(page, "Coder block", /^Random groups/);
  await page.getByPlaceholder("e.g. sentiment, age").fill("framing");
  await expect(page.getByText("never shown to the coder")).toBeVisible();
  await page.getByLabel("Assigned").selectOption("balanced");
  // Its groups, to start with
  await expect(page.getByLabel("Condition 1", { exact: true })).toHaveValue("control");
  await expect(page.getByLabel("Condition 2", { exact: true })).toHaveValue("experiment");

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
  const [framing] = (items[0] as { children: { variable: { options: { value: string }[] } }[] }).children;
  expect(framing.variable.options).toEqual([{ value: "control" }, { value: "experiment" }]);
});

test("branches: a label and a condition, else items; blocks at the top level; the study's end", async ({
  page,
  request,
}) => {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Branches test" });
  await page.goto(`/research/studies/${study.id}/design`);

  // A coder block with a question; the Start row's menu offers only the two kinds of block
  await page.getByRole("button", { name: "Actions for Start", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: /^Survey question/ })).toHaveCount(0);
  await page.getByRole("menuitem", { name: /^Coder block/ }).click();
  await addFromMenu(page, "Coder block", /^Survey question/);
  await page.getByPlaceholder("e.g. sentiment, age").fill("age");

  // A unit block after it, before the study has units: its form says so (a new unit block
  // opens on its layout; its row opens its form)
  await addBlock(page, /^Unit block/);
  await page.getByRole("button", { name: /^Unit block/ }).click();
  await expect(page.getByText("No units yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add them on the Units page" })).toBeVisible();

  // A branch after age, in the coder block (its menu adds below), with a label and a
  // condition (a new branch's is empty until set)
  await addFromMenu(page, "age", /^If\/else branch/);
  await page.getByPlaceholder("e.g. Screen-out").fill("Adults");
  await page.getByRole("button", { name: "Script", exact: true }).click();
  await page.getByPlaceholder(`$var.topics.has("sports") && $var.age.gte(18)`).fill("true");
  // Else items: the branch's form turns its else part on; its row's menu adds to it
  await page.getByRole("checkbox", { name: /^Else/ }).check();
  await addFromMenu(page, "else", /^Survey question/);
  await page.getByPlaceholder("e.g. sentiment, age").fill("guardian");
  await expect(page.getByText("else", { exact: true })).toBeVisible();

  // The study's normal end: a button below the tree, with a message
  await page.getByRole("button", { name: /^End\b(?! here)/ }).last().click();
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
