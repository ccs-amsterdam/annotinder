import { expect, test } from "./fixtures";
import type { APIRequestContext } from "@playwright/test";
import type { DistributionResponse, StudyResponse } from "@annotinder/contracts";
import { DEV_HEADERS, api, createStudy, list } from "./helpers";

// The guide (docs/client.md §7, "Guide"), and who the coders are: a team
// or a crowd, chosen when the study is made.

const QUESTION = { type: "question", name: "q", variable: { type: "confirm", question: "Seen it?" } };

/** Saves a one-question design as it is (the `api` helper would put it in blocks). */
async function saveDesign(request: APIRequestContext, studyId: number): Promise<{ id: number }> {
  const res = await request.fetch(`/api/study/${studyId}/design`, {
    method: "POST",
    headers: DEV_HEADERS,
    data: JSON.stringify({ items: [{ type: "coder_block", children: [QUESTION] }] }),
  });
  expect(res.ok(), `design: ${res.status()}`).toBe(true);
  return (await res.json()) as { id: number };
}

test("who the coders are is chosen when making the study and shown in Settings; the Coders page chooses how they get units", async ({
  page,
  request,
}) => {
  await page.goto("/research");
  await page.getByRole("button", { name: /Create new study/ }).click();
  await page.getByRole("menuitem", { name: /Empty study/ }).click();
  // Making a study asks who the coders are
  await createStudy(page, "Crowd study", "crowd");
  await expect(page.getByRole("button", { name: "Overview" })).toBeVisible();
  const study = (await list<StudyResponse>(request, "/study")).find((s) => s.name === "Crowd study")!;
  expect(study.kind).toBe("crowd");

  // The Coders page: a crowd's setup, every question unanswered, saved once all are answered
  await page.goto(`/research/studies/${study.id}/coders`);
  await expect(page.getByText(/Your study gets its link when you deploy it/)).toBeVisible();
  await page.getByRole("button", { name: "Set up", exact: true }).click();
  const setup = page.getByRole("dialog", { name: "Set up the coders" });
  const save = setup.getByRole("button", { name: "Save", exact: true });
  const ways = setup.getByRole("radiogroup", { name: "How are units divided?" });
  await expect(ways.getByRole("radio", { name: "Everyone codes all units" })).not.toBeChecked();
  await expect(ways.getByRole("radio", { name: "I assign them" })).toHaveCount(0);
  await setup
    .getByRole("radiogroup", { name: "Assign coders to unit groups?" })
    .getByRole("radio", { name: "No" })
    .check();
  await ways.getByRole("radio", { name: "Automatically divide units" }).check();
  await expect(save).toBeDisabled();
  // How coders take part: individual links with a participant id
  const takePart = setup.getByRole("radiogroup", { name: "How do coders take part?" });
  await takePart.getByRole("radio", { name: /Individual links with a participant id/ }).check();
  await expect(setup.getByLabel("URL parameter")).toHaveValue("participant_id");
  await setup.getByLabel("Most coders", { exact: true }).fill("200");
  await save.click();
  await expect(setup).toBeHidden();
  const saved = await api<StudyResponse>(request, "GET", `/study/${study.id}`);
  expect(saved).toMatchObject({ participantParam: { param: "participant_id" }, maxCoders: 200 });
  expect((await api<DistributionResponse>(request, "GET", `/study/${study.id}/distribution`)).draft.mode).toBe(
    "divided",
  );
  await expect(page.getByRole("button", { name: "Change setup" })).toBeVisible();

  // Settings: who they are, and on the Access tab the contact person
  await page.goto(`/research/studies/${study.id}/settings`);
  await expect(page.getByText(/crowd mode/)).toBeVisible();
  await page.getByRole("tab", { name: "Access" }).click();
  await expect(page.getByLabel("Contact person", { exact: true })).toBeVisible();
});

test("who the coders are can't change; a copy of the study can be of the other kind", async ({ request }) => {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "A crowd" });
  const refused = await request.fetch(`/api/study/${study.id}`, {
    method: "PUT",
    headers: DEV_HEADERS,
    data: JSON.stringify({ name: study.name, kind: "team" }),
  });
  expect(refused.status()).toBe(400);
  await saveDesign(request, study.id);
  const copy = await api<StudyResponse>(request, "POST", `/study/${study.id}/copy`, {
    name: "A team",
    kind: "team",
    design: true,
    units: false,
  });
  expect(copy.kind).toBe("team");
  expect(await list(request, `/study/${copy.id}/design`)).toHaveLength(1);
});

test("the guide opens on the page's first slide, or where it was; each slide draws the sample study with a part marked", async ({
  page,
  request,
}) => {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Guided study" });
  await page.goto(`/research/studies/${study.id}/units`);
  await page.getByRole("button", { name: "Guide" }).click();
  const guide = page.getByRole("dialog");
  await expect(guide.getByRole("heading", { name: "Upload the units" })).toBeVisible();
  // The sample, drawn with the real page, the step's part outlined
  const picture = guide.getByRole("img", { name: "The sample study" });
  await expect(picture).toContainText("Upload CSV");
  await expect(guide.getByTestId("guide-mark")).toBeVisible();

  // Next goes through the slides: the design grows
  await guide.getByRole("button", { name: "Add a unit block" }).last().click();
  await expect(guide.getByRole("heading", { name: "Add a unit block" })).toBeVisible();
  await expect(picture).toContainText("Headlines");

  // The menu goes to any slide; opened again on its page, the guide is where it was
  await guide
    .getByRole("navigation", { name: "Guide" })
    .getByRole("button", { name: "How units are assigned to coders" })
    .click();
  await expect(picture).toContainText("I assign them");
  await guide.getByRole("button", { name: "Close" }).first().click();
  await page.getByRole("button", { name: "Coders", exact: true }).click();
  await page.getByRole("button", { name: "Guide" }).click();
  await expect(guide.getByRole("heading", { name: "How units are assigned to coders" })).toBeVisible();

  // A crowd's unit groups, on its Coders page
  await guide.getByRole("navigation", { name: "Guide" }).getByRole("button", { name: "Unit groups" }).click();
  await expect(picture).toContainText("Unit groups");

  // The coding slide is the real coding screen, run in memory
  await guide
    .getByRole("navigation", { name: "Guide" })
    .getByRole("button", { name: "What coders see" })
    .first()
    .click();
  await expect(guide.getByText("Parliament votes to lower the voting age to sixteen")).toBeVisible();
});

test("on a phone the guide's text is above its picture, which fits the width", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Guided on a phone" });
  await page.goto(`/research/studies/${study.id}/design`);
  await page.getByRole("button", { name: "Guide" }).click();
  const guide = page.getByRole("dialog");
  await expect(guide.getByRole("heading", { name: "Add a unit block" })).toBeVisible();
  const text = (await guide.getByRole("listitem").first().boundingBox())!;
  const picture = (await guide.getByRole("img", { name: "The sample study" }).boundingBox())!;
  expect(text.y + text.height).toBeLessThanOrEqual(picture.y);
  expect(picture.x).toBeGreaterThanOrEqual(0);
  expect(picture.x + picture.width).toBeLessThanOrEqual(390);
});

test("every slide draws without an error", async ({ page, request }) => {
  test.setTimeout(120_000);
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Every slide" });
  await page.goto(`/research/studies/${study.id}/units`);
  await page.getByRole("button", { name: "Guide" }).click();
  const guide = page.getByRole("dialog");
  const crashed = page.getByText("Something went wrong");
  const next = guide.locator("button").filter({ has: page.locator("svg.lucide-arrow-right") });
  while ((await next.count()) > 0) {
    const title = await guide.getByRole("heading").first().textContent();
    await next.last().click();
    await expect(guide.getByRole("heading").first()).not.toHaveText(title!);
    await page.waitForTimeout(300);
    await expect(crashed).toHaveCount(0);
  }
});
