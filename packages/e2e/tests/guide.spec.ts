import { expect, test } from "./fixtures";
import type { APIRequestContext } from "@playwright/test";
import { PUBLIC_JOIN, type StudyResponse } from "@annotinder/contracts";
import { DEV_HEADERS, SIGN_IN, api, createStudy, list, question, setJoin, studyLink } from "./helpers";

// The guide (docs/client.md §7, "Guide"), and how coders join: chosen on
// the Coders page, a draft that deploying applies.

const QUESTION = { type: "question", name: "q", variable: { type: "confirm", question: "Seen it?" } };

/** Saves a one-question design as it is (the `api` helper would choose how coders join). */
async function saveDesign(request: APIRequestContext, studyId: number): Promise<{ id: number }> {
  const res = await request.fetch(`/api/study/${studyId}/design`, {
    method: "POST",
    headers: DEV_HEADERS,
    data: JSON.stringify({ items: [{ type: "coder_block", children: [QUESTION] }] }),
  });
  expect(res.ok(), `design: ${res.status()}`).toBe(true);
  return (await res.json()) as { id: number };
}

test("how coders join is chosen on the Coders page; turning sign-in on asks what happens to coders who joined by the link", async ({
  page,
  request,
  browser,
}) => {
  await page.goto("/research");
  await page.getByRole("button", { name: /Create new study/ }).click();
  await page.getByRole("menuitem", { name: /Empty study/ }).click();
  // Making a study doesn't ask how coders join
  await expect(page.getByRole("radio")).toHaveCount(0);
  await createStudy(page, "Join study");
  await expect(page.getByRole("button", { name: "Overview" })).toBeVisible();
  const study = (await list<StudyResponse>(request, "/study")).find((s) => s.name === "Join study")!;
  expect(study.join).toBeNull();
  const join = async () => (await api<StudyResponse>(request, "GET", `/study/${study.id}`)).join;

  // Not chosen yet: the Coders page asks, and a link without sign-in is one of the two answers
  await page.goto(`/research/studies/${study.id}/coders`);
  await expect(page.getByText("The study can be deployed once you have chosen.")).toBeVisible();
  await page.getByRole("button", { name: "Choose" }).click();
  await page.getByRole("radio", { name: /^By a link, without signing in/ }).check();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("By a link, without signing in")).toBeVisible();
  expect(await join()).toEqual({ signIn: false });

  // Deployed, and a coder joins by the link
  const design = await saveDesign(request, study.id);
  await api(request, "PUT", `/study/${study.id}/deployment`, { designVersionId: design.id });
  const coder = await (await browser.newContext()).newPage();
  await coder.goto(await studyLink(request, study));
  await question(coder, "Seen it?");

  // Sign-in turned on: what happens to that coder is asked; Cancel changes nothing
  const turnSignInOn = async () => {
    await page.locator("[data-guide=who-codes]").getByRole("button", { name: "Change" }).click();
    await page.getByRole("radio", { name: /^Sign in by email/ }).check();
    await page.getByRole("button", { name: "Save" }).click();
    return page.getByRole("dialog", { name: "Coders who joined without signing in" });
  };
  await page.reload();
  let asked = await turnSignInOn();
  await expect(asked.getByText(/1 coder can still continue\. They joined by the link/)).toBeVisible();
  await expect(asked.getByRole("button", { name: "Keep" })).toBeVisible();
  await expect(asked.getByRole("button", { name: "Move" })).toHaveCount(0);
  await asked.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("dialog", { name: "How coders join" }).getByRole("button", { name: "Cancel" }).click();
  expect(await join()).toEqual({ signIn: false });

  // Block: saved with the draft, said under the setting, applied by the deploy
  asked = await turnSignInOn();
  await asked.getByRole("button", { name: "Block" }).click();
  await expect(page.getByText("At the next deploy: 1 coder is blocked.")).toBeVisible();
  await expect(page.getByText("Saved; deploy to apply it.")).toBeVisible();
  expect(await join()).toEqual({ signIn: true });
  await coder.reload();
  await question(coder, "Seen it?");
  await api(request, "PUT", `/study/${study.id}/deployment`, { designVersionId: design.id });
  await coder.reload();
  await expect(coder.getByText("You can't continue in this study. Your answers are saved.")).toBeVisible();
});

test("deploying needs how coders join; it can be changed after the first deploy, and the next deploy applies it", async ({
  request,
}) => {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "A study with a link" });
  const { id } = await saveDesign(request, study.id);
  const deploy = () =>
    request.fetch(`/api/study/${study.id}/deployment`, {
      method: "PUT",
      headers: DEV_HEADERS,
      data: JSON.stringify({ designVersionId: id }),
    });
  const unchosen = await deploy();
  expect(unchosen.status()).toBe(400);
  expect(await unchosen.text()).toContain("Choose how coders join first");

  await setJoin(request, study.id, PUBLIC_JOIN);
  expect((await deploy()).status()).toBe(200);
  // No coders are in: sign-in is turned on without a question, as a draft
  await setJoin(request, study.id, SIGN_IN);
  const drafted = await api<StudyResponse>(request, "GET", `/study/${study.id}`);
  expect([drafted.join, drafted.deployedJoin]).toEqual([SIGN_IN, PUBLIC_JOIN]);
  expect((await deploy()).status()).toBe(200);
  expect((await api<StudyResponse>(request, "GET", `/study/${study.id}`)).deployedJoin).toEqual(SIGN_IN);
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
  await guide.getByRole("button", { name: "Add unit questions" }).last().click();
  await expect(guide.getByRole("heading", { name: "Add unit questions" })).toBeVisible();
  await expect(picture).toContainText("Headlines");

  // The menu goes to any slide; opened again on its page, the guide is where it was
  await guide.getByRole("navigation", { name: "Guide" }).getByRole("button", { name: "Unit distribution" }).click();
  await expect(picture).toContainText("A set per coder");
  await guide.getByRole("button", { name: "Close" }).first().click();
  await page.getByRole("button", { name: "Coders", exact: true }).click();
  await page.getByRole("button", { name: "Guide" }).click();
  await expect(guide.getByRole("heading", { name: "Unit distribution" })).toBeVisible();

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
  await expect(guide.getByRole("heading", { name: "Add unit questions" })).toBeVisible();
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
