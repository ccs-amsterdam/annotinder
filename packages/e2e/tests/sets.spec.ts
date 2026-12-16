import { expect, test } from "./fixtures";
import type { StudyResponse, SetGroupResponse } from "@annotinder/contracts";
import { addCoders, answers, api, createStudy, deployDesign, list, question, signIn, studyLink } from "./helpers";

// Sets (docs/architecture.md §6): every column of the CSV is data; the
// Units page offers to make the sets from columns named like a role column
// (coder_set, test_set); a coder signs in on the study's link and gets
// their units, with the overlap units (test_set).

type Groups = SetGroupResponse[];
const counts = (groups: Groups, name: string) =>
  groups.find((g) => g.name === name)?.sets.map((s) => [s.name, s.unitIds.length]);

test("the coder set made from a coder_set column; a signed-in coder codes their units and the overlap units", async ({
  page,
  request,
  browser,
}) => {
  await page.goto("/research");
  await page.getByRole("button", { name: /Create new study/ }).click();
  await page.getByRole("menuitem", { name: /Empty study/ }).click();
  await createStudy(page, "Signed-in coders");
  await expect(page.getByRole("button", { name: "Overview" })).toBeVisible();
  const study = (await list<StudyResponse>(request, "/study")).find((j) => j.name === "Signed-in coders")!;
  // The coders the file's coder_set column names
  const ids = await addCoders(request, study.id, ["s1", "s2"]);
  // The coder set holds the coders' ids; the page shows their names
  const names: Record<string, string> = { [ids.s1!]: "s1", [ids.s2!]: "s2" };
  const named = (rows: (string | number)[][] | undefined) =>
    (rows ?? []).map(([id, n]) => [names[String(id)] ?? id, n]);

  // Units, with columns named like role columns: data, and the sets made from them
  await page.getByRole("button", { name: "Units", exact: true }).click();
  await page.getByRole("button", { name: /Upload CSV/ }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "articles.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "id,text,coder_set,test_set\nu1,First text,s1@example.org,\nu2,Second text,S2@example.org,\nu3,Shared text,,overlap\n",
    ),
  });
  await page.getByRole("button", { name: /Use column names/ }).click();
  await page.getByRole("button", { name: /Upload 3 units/ }).click();
  await expect(page.getByRole("button", { name: /^(Upload 3 units|Uploading)/ })).toHaveCount(0);
  for (const column of ["coder_set", "test_set"]) {
    await page.getByRole("button", { name: `Make sets from ${column}` }).click();
    await expect(page.getByLabel("Set column")).toHaveValue(column);
    await page.getByRole("button", { name: "Make the sets" }).click();
    await expect(page.getByRole("button", { name: "Make the sets" })).toHaveCount(0);
  }
  await expect(page.getByRole("button", { name: /^s2 1$/ })).toBeVisible();
  const groups = await api<Groups>(request, "GET", `/study/${study.id}/sets`);
  expect(named(counts(groups, "coder_set")).sort()).toEqual([
    ["s1", 1],
    ["s2", 1],
  ]);
  expect(counts(groups, "test_set")).toEqual([["overlap", 1]]);

  // Coders sign in, with the overlap units first
  await deployDesign(request, study.id, {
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

  // More units, without the role columns: added to the coder set on request (the test units stay)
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
      return [named(counts(after, "coder_set")).sort(), counts(after, "test_set")];
    })
    .toEqual([
      [
        ["s1", 2],
        ["s2", 2],
      ],
      [["overlap", 1]],
    ]);
});
