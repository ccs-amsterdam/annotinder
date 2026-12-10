import { expect, test } from "./fixtures";
import type { CoderSet, StudyResponse, SetGroupResponse } from "@annotinder/contracts";
import { addCoders, answers, api, createStudy, list, question, signIn, studyLink } from "./helpers";

// Sets (docs/architecture.md §6): columns of the CSV named like a role
// column (coder_set, test_set) are that column; an expert coder signs in on
// the study's link and gets their units, with the overlap units (test_set).

type Groups = SetGroupResponse[];
const counts = (groups: Groups, name: string) =>
  groups.find((g) => g.name === name)?.sets.map((s) => [s.name, s.unitIds.length]);

test("a coder_set column makes coder sets, named after coders; a signed-in coder codes their units and the overlap units", async ({
  page,
  request,
  browser,
}) => {
  await page.goto("/research");
  await page.getByRole("button", { name: /Create new study/ }).click();
  await page.getByRole("menuitem", { name: /Empty study/ }).click();
  await createStudy(page, "Expert coders");
  await expect(page.getByRole("button", { name: "Overview" })).toBeVisible();
  const study = (await list<StudyResponse>(request, "/study")).find((j) => j.name === "Expert coders")!;
  // Coders named like the file's coder sets: each gets the set with their name
  const ids = await addCoders(request, study.id, ["s1", "s2"]);

  // Units, with role columns: their names say what they are
  await page.getByRole("button", { name: "Units", exact: true }).click();
  await page.getByRole("button", { name: /Upload CSV/ }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "articles.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("id,text,coder_set,test_set\nu1,First text,s1,\nu2,Second text,s2,\nu3,Shared text,,overlap\n"),
  });
  await page.getByRole("button", { name: /Use column names/ }).click();
  await page.getByRole("button", { name: /Upload 3 units/ }).click();
  // Done once the form closes: the units first, then each role column (s2's count can show before the test_set is in)
  await expect(page.getByRole("button", { name: /^(Upload 3 units|Uploading)/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^s2 1$/ })).toBeVisible();
  const groups = await api<Groups>(request, "GET", `/study/${study.id}/sets`);
  expect(counts(groups, "coder_set")!.sort()).toEqual([
    ["s1", 1],
    ["s2", 1],
  ]);
  expect(counts(groups, "test_set")).toEqual([["overlap", 1]]);
  const owners = await api<CoderSet[]>(request, "GET", `/study/${study.id}/coder-sets`);
  expect(owners.map((s) => [s.name, s.coder]).sort()).toEqual([
    ["s1", ids.s1],
    ["s2", ids.s2],
  ]);

  // Expert coders, with the overlap units first
  const codebook = await api<{ id: number }>(request, "POST", `/study/${study.id}/design`, {
    session: { invite: { mode: "coders" } },
    items: [
      {
        type: "unit_loop",
        id: "loop_1",
        units: { overlap: "before" },
        children: [
          { type: "layout", template: "$unit.text" },
          {
            type: "question",
            name: "topic",
            variable: { type: "nominal", question: "Topic?", options: [{ value: "politics" }, { value: "other" }] },
          },
        ],
      },
    ],
  });
  await api(request, "PUT", `/study/${study.id}/deployment`, { designVersionId: codebook.id });

  // Coder s2, signed in on the study's link: the overlap unit, then their own
  const coder = await (await browser.newContext()).newPage();
  await signIn(coder, "s2");
  await coder.goto(await studyLink(request, study));
  for (const text of ["Shared text", "Second text"]) {
    await question(coder, "Topic?");
    await expect(coder.getByText(text)).toBeVisible();
    await coder.getByRole("button", { name: /politics/ }).click();
  }
  await expect(coder.getByText(/completed|Thank you/i).first()).toBeVisible();
  await expect.poll(async () => (await answers(request, study.id)).length).toBe(2);

  // More units, without the role columns: added to the coder sets on request (the test units stay)
  await page.getByRole("button", { name: "Units", exact: true }).click();
  await page.getByRole("button", { name: /Upload CSV/ }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "more.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("id,text\nu4,Fourth text\nu5,Fifth text\n"),
  });
  await expect(page.getByLabel("New units in test_set")).toHaveCount(0);
  await page.getByLabel("New units in coder_set").selectOption("distribute");
  await page.getByRole("button", { name: /Upload 2 units/ }).click();
  await expect
    .poll(async () => {
      const after = await api<Groups>(request, "GET", `/study/${study.id}/sets`);
      return [counts(after, "coder_set")!.sort(), counts(after, "test_set")];
    })
    .toEqual([
      [
        ["s1", 2],
        ["s2", 2],
      ],
      [["overlap", 1]],
    ]);
});

test("coders sign themselves up, get the next coder set, and code another set", async ({ page, request, browser }) => {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Sign-up" });
  await api(request, "POST", `/study/${study.id}/units`, {
    units: ["One", "Two", "Three"].map((t, i) => ({ externalId: `u${i + 1}`, data: { text: `${t} text` } })),
  });
  const units = await list<{ id: number; externalId: string }>(request, `/study/${study.id}/units`);
  const id = (e: string) => units.find((u) => u.externalId === e)!.id;
  await api(request, "PUT", `/study/${study.id}/sets/coder_set`, {
    sets: [
      { name: "set01", unitIds: [id("u1")] },
      { name: "set02", unitIds: [id("u2"), id("u3")] },
    ],
  });
  const codebook = await api<{ id: number }>(request, "POST", `/study/${study.id}/design`, {
    session: { invite: { mode: "coders" } },
    items: [
      {
        type: "unit_loop",
        id: "loop_1",
        children: [
          { type: "layout", template: "$unit.text" },
          {
            type: "question",
            name: "topic",
            variable: { type: "nominal", question: "Topic?", options: [{ value: "politics" }, { value: "other" }] },
          },
        ],
      },
    ],
  });

  // On the Coders page: sign-up and more sets, live
  await page.goto(`/research/studies/${study.id}/coders`);
  await page.getByLabel(/Let coders sign themselves up/).check();
  await page.getByLabel(/Offer another coder set/).check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await api(request, "PUT", `/study/${study.id}/deployment`, { designVersionId: codebook.id });

  // A newcomer signs in on the link: they get set01, then take set02 at the end
  const coder = await (await browser.newContext()).newPage();
  await signIn(coder, "erin");
  await coder.goto(await studyLink(request, study));
  const code = async (text: string) => {
    await question(coder, "Topic?");
    await expect(coder.getByText(text)).toBeVisible();
    await coder.getByRole("button", { name: /politics/ }).click();
  };
  await code("One text");
  await coder.getByRole("button", { name: "Code another set" }).click();
  await code("Two text");
  await code("Three text");
  await expect(coder.getByText(/completed|Thank you/i).first()).toBeVisible();
  await expect(coder.getByRole("button", { name: "Code another set" })).toHaveCount(0);
  const owners = await api<CoderSet[]>(request, "GET", `/study/${study.id}/coder-sets`);
  expect(new Set(owners.map((s) => s.coder)).size).toBe(1);
  expect(owners.every((s) => s.coder)).toBe(true);

  // Nothing left for the next one
  const late = await (await browser.newContext()).newPage();
  await signIn(late, "finn");
  await late.goto(await studyLink(request, study));
  await expect(late.getByText("This study is full")).toBeVisible();
});
