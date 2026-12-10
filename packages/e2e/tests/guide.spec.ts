import { expect, test } from "./fixtures";
import type { StudyResponse } from "@annotinder/contracts";
import { DEV_HEADERS, addCoders, api, createStudy, list } from "./helpers";

// The guide (docs/client.md §7, "Guide"), and who codes: chosen on the
// Coders page, fixed by the study's first deploy.

const QUESTION = { type: "question", name: "q", variable: { type: "confirm", question: "?" } };

test("who codes is chosen on the Coders page; a crowd's first deploy deletes leftover expert coders and fixes it", async ({
  page,
  request,
}) => {
  await page.goto("/research");
  await page.getByRole("button", { name: /Create new study/ }).click();
  await page.getByRole("menuitem", { name: /Empty study/ }).click();
  // Making a study doesn't ask who codes
  await expect(page.getByRole("radio")).toHaveCount(0);
  await createStudy(page, "Who codes study");
  await expect(page.getByRole("button", { name: "Overview" })).toBeVisible();
  const study = (await list<StudyResponse>(request, "/study")).find((s) => s.name === "Who codes study")!;
  expect(study.coderKind).toBeNull();
  await addCoders(request, study.id, ["anna", "bob", "carl"]);
  await api(request, "POST", `/study/${study.id}/units`, { units: [{ externalId: "u1", data: { text: "A text" } }] });

  // Not chosen: two cards, and the choice can be changed until the first deploy
  await page.goto(`/research/studies/${study.id}/coders`);
  await page.getByRole("radio", { name: /^Expert coders/ }).click();
  await expect
    .poll(async () => (await api<StudyResponse>(request, "GET", `/study/${study.id}`)).coderKind)
    .toBe("expert");
  await page.getByRole("radio", { name: /^Crowd/ }).click();
  await expect
    .poll(async () => (await api<StudyResponse>(request, "GET", `/study/${study.id}`)).coderKind)
    .toBe("crowd");
  // A crowd while the study has expert coders: said, with the way to delete them
  const unused = page.getByRole("status").filter({ hasText: /3 expert coders.* aren't used by this study/ });
  await expect(unused).toBeVisible();
  await expect(unused.getByRole("button", { name: "Delete them" })).toBeVisible();

  // The first deploy says beforehand that it deletes them, and fixes who codes
  const design = await api<{ id: number }>(request, "POST", `/study/${study.id}/design`, { items: [QUESTION] });
  await page.goto(`/research/studies/${study.id}/deploy`);
  await expect(page.getByText(/3 expert coders aren't used and will be deleted/)).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "Deploy", exact: true }).click();
  await expect
    .poll(
      async () =>
        (await api<{ designVersionId: number } | null>(request, "GET", `/study/${study.id}/deployment`))
          ?.designVersionId,
    )
    .toBe(design.id);
  expect(await list(request, `/study/${study.id}/coders`)).toEqual([]);
  await page.goto(`/research/studies/${study.id}/coders`);
  await expect(page.getByText(/Fixed since the first deploy/)).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Expert coders/ })).toHaveCount(0);
});

test("deploying needs who codes; after the first deploy it can't be changed", async ({ request }) => {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "A crowd's study" });
  /** Saves a design as it is given (the `api` helper would choose a crowd), and tries to deploy it. */
  const deployed = async () => {
    const res = await request.fetch(`/api/study/${study.id}/design`, {
      method: "POST",
      headers: DEV_HEADERS,
      data: JSON.stringify({ items: [QUESTION] }),
    });
    const version = (await res.json()) as { id: number };
    const deploy = await request.fetch(`/api/study/${study.id}/deployment`, {
      method: "PUT",
      headers: DEV_HEADERS,
      data: JSON.stringify({ designVersionId: version.id }),
    });
    return { status: deploy.status(), text: await deploy.text() };
  };
  const whoCodes = (coderKind: string) =>
    request.fetch(`/api/study/${study.id}`, {
      method: "PUT",
      headers: DEV_HEADERS,
      data: JSON.stringify({ name: study.name, coderKind }),
    });
  const unchosen = await deployed();
  expect(unchosen.status).toBe(400);
  expect(unchosen.text).toContain("Choose who codes first");

  expect((await whoCodes("crowd")).status()).toBe(200);
  expect((await deployed()).status).toBe(200);
  const other = await whoCodes("expert");
  expect(other.status()).toBe(409);
  expect(await other.text()).toContain("coder_kind_fixed");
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
  await guide.getByRole("button", { name: "Add a unit loop" }).last().click();
  await expect(guide.getByRole("heading", { name: "Add a unit loop" })).toBeVisible();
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
  await expect(guide.getByRole("heading", { name: "Add a unit loop" })).toBeVisible();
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
