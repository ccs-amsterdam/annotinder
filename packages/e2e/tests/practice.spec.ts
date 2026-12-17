import { expect, test } from "./fixtures";
import type { StudyResponse } from "@annotinder/contracts";
import { addCoders, api, createStudy, list, openAndJoin, question, signIn, studyLink } from "./helpers";

// Practice and check units (docs/architecture.md §6.2): a practice question
// tells the coder when they are wrong, and they answer again; a check unit is checked silently, and
// running out of health ends the session at a screen-out.

test("a practice question gives feedback when wrong, answered again until right; a wrong check unit ends the session at a screen-out", async ({
  page,
  request,
  browser,
}) => {
  await page.goto("/research");
  await page.getByRole("button", { name: /Create new study/ }).click();
  await page.getByRole("menuitem", { name: /Empty study/ }).click();
  await createStudy(page, "Checked coders");
  await expect(page.getByRole("button", { name: "Overview" })).toBeVisible();
  const study = (await list<StudyResponse>(request, "/study")).find((j) => j.name === "Checked coders")!;
  await addCoders(request, study.id, ["s1"]);

  // The design first: each checked question names its right-answer column, practice ones a message
  const codebook = await api<{ id: number }>(request, "POST", `/study/${study.id}/design`, {
    items: [
      {
        type: "unit_loop",
        id: "loop_1",
        units: {
          practice: "before",
          practiceAnswers: {
            questions: [{ question: "topic", answer: "answer_topic", message: "$unit.feedback_topic" }],
          },
          check: "after",
          checkAnswers: {
            questions: [{ question: "topic", answer: "answer_topic" }],
            health: { start: 1, wrong: -1, message: "Sorry, this study is over for you." },
          },
        },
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
  // Units with a coder set, test units and right answers (the sets made from the columns named like them)
  await page.getByRole("button", { name: "Units", exact: true }).click();
  await page.getByRole("button", { name: /Upload CSV/ }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "units.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "id,text,coder_set,test_set,answer_topic,feedback_topic\n" +
        "p1,Practice text,,practice,politics,It is about an election.\n" +
        "p2,Second practice,,practice,politics|other,\n" +
        "u1,Own text,s1@example.org,,,\n" +
        "g1,Check text,,check,politics,\n",
    ),
  });
  await page.getByRole("button", { name: /Use column names/ }).click();
  await page.getByRole("button", { name: /Upload 4 units/ }).click();
  await expect(page.getByRole("button", { name: /^(Upload 4 units|Uploading)/ })).toHaveCount(0);
  for (const column of ["coder_set", "test_set"]) {
    await page.getByRole("button", { name: `Make sets from ${column}` }).click();
    await page.getByRole("button", { name: "Make the sets" }).click();
    await expect(page.getByRole("button", { name: "Make the sets" })).toHaveCount(0);
  }
  await expect(page.getByRole("button", { name: /^s1 1$/ })).toBeVisible();

  await api(request, "PUT", `/study/${study.id}/deployment`, { designVersionId: codebook.id });
  const coder = await (await browser.newContext()).newPage();
  await signIn(coder, "s1");
  await openAndJoin(coder, await studyLink(request, study));

  // The practice unit, answered wrongly: feedback with the question, and answering again until right
  await question(coder, "Topic?");
  await expect(coder.getByText("Practice text")).toBeVisible();
  await coder.getByRole("button", { name: "other", exact: true }).click();
  await expect(coder.getByText("Not quite")).toBeVisible();
  await expect(coder.getByText("It is about an election.")).toBeVisible();
  await expect(coder.getByText("Practice text")).toBeVisible();
  await coder.getByRole("button", { name: "politics", exact: true }).click();
  await expect(coder.getByRole("status").filter({ hasText: "Correct" })).toBeVisible();

  // The second practice unit accepts either answer: a check, then on
  await expect(coder.getByText("Second practice")).toBeVisible();
  await coder.getByRole("button", { name: "other", exact: true }).click();
  await expect(coder.getByRole("status").filter({ hasText: "Correct" })).toBeVisible();

  // Their own unit
  await expect(coder.getByText("Own text")).toBeVisible();
  await coder.getByRole("button", { name: "politics", exact: true }).click();

  // The check unit looks like any other; a wrong answer ends the session here
  await expect(coder.getByText("Check text")).toBeVisible();
  await coder.getByRole("button", { name: "other", exact: true }).click();
  await expect(coder.getByText("Sorry, this study is over for you.")).toBeVisible();
});

test("the right answers of check units, written in the loop editor", async ({ page, request }) => {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Check answers" });
  const units = await api<{ id: number; externalId: string }[]>(request, "POST", `/study/${study.id}/units`, {
    units: [
      { externalId: "u1", data: { text: "Own text" } },
      { externalId: "g1", data: { text: "An election report" } },
    ],
  });
  const id = (externalId: string) => units.find((u) => u.externalId === externalId)!.id;
  await api(request, "PUT", `/study/${study.id}/sets/test_set`, {
    sets: [{ name: "check", unitIds: [id("g1")] }],
  });
  await api(request, "POST", `/study/${study.id}/design`, {
    items: [
      {
        type: "unit_loop",
        id: "loop_1",
        name: "articles",
        units: { check: "after", checkAnswers: { questions: [{ question: "topic", answer: "topic_answer" }] } },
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

  await page.goto("/research");
  await page.getByText("Check answers").click();
  await page.getByRole("button", { name: "Questions", exact: true }).click();
  // The loop's form: which units coders get
  await page
    .getByRole("button", { name: /^Unit block/ })
    .first()
    .click();
  // The check units are listed with their place, their checks and the column of their right answers
  await expect(page.getByLabel("Where check units go")).toHaveValue("after");
  await expect(page.getByLabel("topic: column with the right answers")).toHaveValue("topic_answer");
  await page.getByRole("button", { name: "Write check answers…" }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("An election report")).toBeVisible();
  await expect(dialog.getByText("0 of 1 have answers")).toBeVisible();
  await dialog.getByRole("button", { name: "politics" }).click();
  await dialog.getByRole("button", { name: "other" }).click();
  await expect(dialog.getByLabel("topic: cell")).toHaveValue("politics|other");
  await dialog.getByRole("button", { name: /Save 1 unit/ }).click();
  await expect(dialog).toBeHidden();

  const page1 = await api<{ units: { externalId: string; data: Record<string, unknown> }[] }>(
    request,
    "GET",
    `/study/${study.id}/units/page?offset=0&limit=10`,
  );
  expect(page1.units.find((u) => u.externalId === "g1")!.data.topic_answer).toBe("politics|other");
});
