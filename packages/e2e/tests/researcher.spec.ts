import { type Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { unzipSync, strFromU8 } from "fflate";
import type { StudyResponse } from "@annotinder/contracts";
import { answers, api, createStudy, fromExample, list, publicSwipe, question, studyLink } from "./helpers";

// The researcher UI, in a real browser (development login).

async function downloadZip(
  page: Page,
  format: "CSV" | "Excel (.xlsx)" = "CSV",
  chooseNames = false,
): Promise<Record<string, string>> {
  await page.getByRole("button", { name: "Results", exact: true }).click();
  await page.getByRole("tab", { name: "Download" }).click();
  await page.getByLabel(format).check();
  if (chooseNames) {
    // The coders' names and addresses: the download waits for a choice (remembered for the next one)
    await expect(page.getByRole("button", { name: "Download", exact: true })).toBeDisabled();
    await page.getByRole("radiogroup", { name: "Name" }).getByLabel("Include").check();
    await page.getByRole("radiogroup", { name: "Email address" }).getByLabel("Leave out").check();
  }
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Download", exact: true }).click(),
  ]);
  const bytes = await (await download.createReadStream()).toArray();
  const files = unzipSync(new Uint8Array(Buffer.concat(bytes)));
  return Object.fromEntries(Object.entries(files).map(([name, data]) => [name, strFromU8(data)]));
}

const csvRows = (csv: string) => csv.replace(/^﻿/, "").trim().split(/\r?\n/);

test("a study from an example: the dialog, the overview note, and its results in the download", async ({ page }) => {
  await page.goto("/research");
  await page.getByRole("button", { name: /Create new study/ }).click();
  await page.getByRole("menuitem", { name: /From an example/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Sentiment by swiping/ })
    .click();
  await page.getByRole("button", { name: "Create study" }).click();
  await expect(page.getByText(/Made from the example/)).toBeVisible();

  const files = await downloadZip(page, "CSV", true);
  for (const name of [
    "README.txt",
    "annotations.csv",
    "sessions.csv",
    "coders.csv",
    "units.csv",
    "variables.csv",
    "devices.csv",
    "timings.csv",
    "deleted_coders.csv",
  ]) {
    expect(Object.keys(files)).toContain(name);
  }
  // Anna, Bob and Carla, 10 units each
  expect(csvRows(files["annotations.csv"])).toHaveLength(1 + 30);
  expect(csvRows(files["sessions.csv"])).toHaveLength(1 + 3);
  // The study's coders, by id, with their names as chosen
  const coders = csvRows(files["coders.csv"]);
  expect(coders).toHaveLength(1 + 3);
  expect(coders[0]).toBe("coder,joined_by,coder_blocked,pseudo_id,name,created");
  expect(coders.some((row) => row.includes(",anna,"))).toBe(true);

  // For spreadsheets: one workbook, a sheet per table
  const workbook = await downloadZip(page, "Excel (.xlsx)");
  expect(Object.keys(workbook)).toContain("results.xlsx");
  expect(Object.keys(workbook)).not.toContain("annotations.csv");

  // The raw export, as the server keeps it: JSON lines and a manifest (under the download settings)
  await page.getByText("Download settings").click();
  const [raw] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Raw export", exact: true }).click(),
  ]);
  const rawFiles = unzipSync(new Uint8Array(Buffer.concat(await (await raw.createReadStream()).toArray())));
  const manifest = JSON.parse(strFromU8(rawFiles["manifest.json"])) as { counts: Record<string, number> };
  expect(manifest.counts["answers.jsonl"]).toBe(30);
  expect(raw.suggestedFilename()).toMatch(/_results_.*\.zip$/);
});

test("results so far: answers per question, and agreement with each coder's", async ({ page, request }) => {
  const { study } = await fromExample(request, "swipe-sentiment");
  await page.goto(`/research/studies/${study.id}/results`);
  await page.getByRole("tab", { name: "Questions" }).click();
  // The design's labels, and the counts of the 3 coders' 30 answers
  await expect(page.getByText("30 answered")).toBeVisible();
  await expect(page.getByText("Good news", { exact: true })).toBeVisible();
  if (process.env.E2E_SHOTS)
    await page.screenshot({ path: `${process.env.E2E_SHOTS}/results-questions.png`, fullPage: true });

  await page.getByRole("tab", { name: "Agreement" }).click();
  await expect(page.getByRole("cell", { name: "0.61" })).toBeVisible();
  await page.getByRole("button", { name: /sentiment/ }).click();
  await expect(page.getByRole("cell", { name: "bob", exact: true })).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Mean kappa" })).toBeVisible();
  // Kappa per pair: a matrix of the three coders
  await page.getByRole("button", { name: "Kappa per pair" }).click();
  await expect(page.getByRole("rowheader", { name: "anna" })).toBeVisible();
  await expect(page.getByRole("rowheader")).toHaveCount(3);
  if (process.env.E2E_SHOTS)
    await page.screenshot({ path: `${process.env.E2E_SHOTS}/results-agreement.png`, fullPage: true });

  // Units several coders answered, most disagreement first; one with each coder's answer
  await page.getByRole("tab", { name: "Units" }).click();
  await page.locator("tbody button").first().click();
  await expect(page.getByRole("button", { name: "Back to the units" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "carla", exact: true })).toBeVisible();
  if (process.env.E2E_SHOTS)
    await page.screenshot({ path: `${process.env.E2E_SHOTS}/results-unit.png`, fullPage: true });

  await page.getByRole("tab", { name: "Coders" }).click();
  await expect(page.getByRole("columnheader", { name: "Seconds per unit" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "anna", exact: true })).toBeVisible();
  if (process.env.E2E_SHOTS)
    await page.screenshot({ path: `${process.env.E2E_SHOTS}/results-coders.png`, fullPage: true });
});

test("your first study, as the help describes it: units, a design, deploy, a link, code", async ({
  page,
  request,
  browser,
}) => {
  // 1. Create a study: a crowd, who come by the link
  await page.goto("/research");
  await page.getByRole("button", { name: /Create new study/ }).click();
  await page.getByRole("menuitem", { name: /Empty study/ }).click();
  await createStudy(page, "News pilot", "crowd");
  await expect(page.getByRole("button", { name: "Overview" })).toBeVisible();
  const study = (await list<StudyResponse>(request, "/study")).find((j) => j.name === "News pilot")!;

  // 2. Upload the units
  const nav = page.getByRole("navigation", { name: "Study" });
  await nav.getByRole("button", { name: "Units", exact: true }).click();
  await page.getByRole("button", { name: /Upload CSV/ }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "articles.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "id,headline,text\n" +
        "a1,Storm hits the coast,Heavy rain caused flooding in several towns.\n" +
        "a2,Minister resigns,The minister stepped down after a dispute.\n" +
        "a3,Local team wins cup,The final ended 2-1 after extra time.\n",
    ),
  });
  await page.getByRole("button", { name: /Use column names/ }).click();
  await page.getByRole("button", { name: /Upload 3 units/ }).click();
  await expect.poll(async () => (await list<unknown>(request, `/study/${study.id}/units`)).length).toBe(3);

  expect((await api<StudyResponse>(request, "GET", `/study/${study.id}`)).kind).toBe("crowd");

  // 3-6. A design (written through the API: the editor has its own unit tests), published
  const codebook = await api<{ id: number }>(request, "POST", `/study/${study.id}/design`, {
    note: "v1",
    items: [
      {
        type: "unit_loop",
        id: "loop_1",
        label: "News articles",
        children: [
          { type: "layout", template: "# $unit.headline\n\n$unit.text" },
          {
            type: "question",
            name: "topic",
            variable: {
              type: "nominal",
              question: "What is this article mainly about?",
              options: [
                { value: "politics", label: "Politics" },
                { value: "disasters", label: "Disasters" },
                { value: "sports", label: "Sports" },
              ],
            },
          },
        ],
      },
    ],
  });
  await nav.getByRole("button", { name: "Deploy", exact: true }).click();
  await page.getByRole("main").getByRole("button", { name: "Deploy", exact: true }).click();
  await expect
    .poll(
      async () =>
        (await api<{ designVersionId: number } | null>(request, "GET", `/study/${study.id}/deployment`))
          ?.designVersionId,
    )
    .toBe(codebook.id);
  // The Deploy page's History tab lists the deploy: the first
  await page.getByRole("tab", { name: "History" }).click();
  await expect(page.getByRole("table", { name: "Deploys" }).getByText("#1")).toBeVisible();
  await expect(page.getByRole("table", { name: "Deploys" }).getByText("First deploy")).toBeVisible();
  await page.getByRole("tab", { name: "Deploy" }).click();

  // 7. Link coders: deploying made the study's link, which the Deploy page shows
  await expect(page.getByText("Share this link:")).toBeVisible();
  await expect(page.getByText(/Anyone with the link can join/)).toBeVisible();
  const link = await studyLink(request, study);

  // A coder codes the three articles
  const coder = await (await browser.newContext()).newPage();
  await coder.goto(link);
  for (const [i, topic] of ["Disasters", "Politics", "Sports"].entries()) {
    await question(coder, "What is this article mainly about?");
    await coder.getByRole("button", { name: new RegExp(topic) }).click();
    // The answer shows a moment before the next article comes
    await expect.poll(async () => (await answers(request, study.id)).length).toBe(i + 1);
  }
  await expect(coder.getByText(/completed|Thank you/i).first()).toBeVisible();
  await expect.poll(async () => (await answers(request, study.id)).length).toBe(3);

  // 8. The download has them
  const files = await downloadZip(page);
  expect(csvRows(files["annotations.csv"])).toHaveLength(1 + 3);
});

test("a coded unit removed is not served after the deploy, restored it is back; the download marks it", async ({
  page,
  request,
  browser,
}) => {
  const { study, link } = await publicSwipe(request, 2);
  const swipeQuestion = "Is this headline good news or bad news?";
  const deployUnits = async () => {
    const { designVersionId } = await api<{ designVersionId: number }>(request, "GET", `/study/${study.id}/deployment`);
    await api(request, "PUT", `/study/${study.id}/deployment`, { designVersionId, units: true });
  };
  /** A new coder codes all they get: the headlines they were shown. */
  const codeAll = async () => {
    const coder = await (await browser.newContext()).newPage();
    await coder.goto(link);
    const shown: string[] = [];
    for (;;) {
      const done = coder.getByText(/completed|Thank you/i).first();
      await expect(coder.getByText(swipeQuestion).first().or(done)).toBeVisible();
      if (await done.isVisible()) return shown;
      const headline = await coder.getByRole("heading", { name: /^Headline/ }).textContent();
      shown.push(headline!);
      await coder.keyboard.press("ArrowRight");
      await expect(coder.getByRole("heading", { name: headline! })).toHaveCount(0);
    }
  };
  expect((await codeAll()).sort()).toEqual(["Headline 1", "Headline 2"]);

  await page.goto(`/research/studies/${study.id}/units`);
  await page.getByRole("button", { name: "Actions for h1" }).click();
  await page.getByRole("menuitem", { name: "Remove…" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("button", { name: "Actions for h1" })).toHaveCount(0);
  await deployUnits();
  expect(await codeAll()).toEqual(["Headline 2"]);
  // Its answers stay, and the download marks it
  expect((await answers(request, study.id)).filter((a) => a.externalId === "h1")).toHaveLength(1);
  const units = csvRows((await downloadZip(page))["units.csv"]).map((row) => row.split(","));
  const removed = units[0].indexOf("removed");
  expect(units.slice(1).map((row) => [row[1], row[removed]])).toEqual([
    ["h1", "true"],
    ["h2", "false"],
  ]);

  await page.getByRole("button", { name: "Units", exact: true }).click();
  await page.getByRole("button", { name: /^Removed/ }).click();
  await page.getByRole("button", { name: "Actions for h1" }).click();
  await page.getByRole("menuitem", { name: "Restore" }).click();
  await expect(page.getByText("No removed units.")).toBeVisible();
  await deployUnits();
  expect((await codeAll()).sort()).toEqual(["Headline 1", "Headline 2"]);
});
