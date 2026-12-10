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
  // Design and Coders wait for the units
  await expect(page.getByRole("button", { name: "Coders", exact: true })).toBeDisabled();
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
  const unused = page.getByRole("status").filter({ hasText: "3 expert coders aren't used by this study" });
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
        (await api<{ designVersionId: number }>(request, "GET", `/study/${study.id}/deployment`)).designVersionId,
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

test("the guide opens on the page's section, where it was; Show me points at the real button", async ({
  page,
  request,
}) => {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Guided study" });
  // A design with expert coders: the Coders page has the buttons to add them
  await api(request, "POST", `/study/${study.id}/design`, {
    session: { invite: { mode: "coders" } },
    items: [QUESTION],
  });
  await page.goto(`/research/studies/${study.id}/units`);
  await page.getByRole("button", { name: "Guide" }).click();
  const guide = page.getByRole("dialog");
  await expect(guide.getByRole("heading", { name: "What coders code" })).toBeVisible();
  // The sample, drawn with the real page
  await expect(guide.getByRole("img", { name: "The sample study" })).toContainText("Parliament votes");
  await guide.getByRole("button", { name: "Show me" }).click();
  await expect(guide).toBeHidden();
  await expect(page.getByRole("status").filter({ hasText: "Upload a CSV" })).toBeVisible();
  await page.getByRole("button", { name: "Back to the guide" }).click();
  await expect(page.getByRole("heading", { name: "What coders code" })).toBeVisible();

  // Its menu goes to any step; Show me goes to the step's page
  await guide
    .getByRole("navigation", { name: "Guide" })
    .getByRole("button", { name: "Who codes", exact: true })
    .click();
  await expect(guide.getByRole("heading", { name: "Who codes", exact: true })).toBeVisible();
  await guide.getByRole("button", { name: "Show me" }).click();
  await expect(page).toHaveURL(/\/coders$/);
  await expect(page.getByRole("status").filter({ hasText: "Who codes: expert coders or a crowd" })).toBeVisible();
  await page.getByRole("button", { name: "Got it" }).click();
  // Opened again on this page: where it was
  await page.getByRole("button", { name: "Guide" }).click();
  await expect(guide.getByRole("heading", { name: "Who codes", exact: true })).toBeVisible();

  // The Coders page has its own section: its Show me points at that page's buttons
  await guide
    .getByRole("navigation", { name: "Guide" })
    .getByRole("button", { name: /A set per coder/ })
    .click();
  await expect(guide.getByRole("heading", { name: "A set per coder" })).toBeVisible();
  await guide.getByRole("button", { name: "Show me" }).click();
  await expect(page).toHaveURL(/\/coders$/);
  await expect(
    page.getByRole("status").filter({ hasText: /^A set per coder: the coders, coders per unit, test units/ }),
  ).toBeVisible();
});

test("the guide starts with a study's five steps, then the editor with its parts marked; its text links to the help", async ({
  page,
  request,
}) => {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Guided from the start" });
  await page.goto(`/research/studies/${study.id}/overview`);
  await page.getByRole("button", { name: "Guide" }).click();
  const guide = page.getByRole("dialog").filter({ has: page.getByRole("navigation", { name: "Guide" }) });
  await expect(guide.getByRole("heading", { name: "A study in five steps" })).toBeVisible();
  // The step's text is Markdown: a numbered list
  await expect(guide.getByRole("listitem")).toHaveCount(5);
  await expect(guide.getByRole("listitem").first()).toContainText("Design: what coders see and answer");

  // The overview: the whole sample editor, its two parts numbered as the text's list
  await guide.getByRole("button", { name: "The design editor" }).last().click();
  await expect(guide.getByRole("heading", { name: "The design editor" })).toBeVisible();
  const picture = guide.getByRole("img", { name: "The sample study" });
  await expect(picture).toContainText("Parliament votes");
  await expect(picture.locator(".guide-number")).toHaveText(["1", "2"]);

  // The tree's step shows only the tree: the unit's preview is cut off
  await guide.getByRole("button", { name: "The tree" }).last().click();
  await expect(picture).toContainText("news_use");
  await expect(picture.getByText("Parliament votes")).not.toBeInViewport();

  // A link to a help topic opens it
  await guide.getByRole("button", { name: "Back", exact: true }).click();
  await guide.getByRole("link", { name: "design editor" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "The design editor" })).toBeVisible();
});

test("on a phone the guide's text is above its picture, which fits the width", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 780 });
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Guided on a phone" });
  await page.goto(`/research/studies/${study.id}/design`);
  await page.getByRole("button", { name: "Guide" }).click();
  const guide = page.getByRole("dialog");
  await guide.getByRole("button", { name: "The tree" }).click();
  await expect(guide.getByRole("heading", { name: "The tree" })).toBeVisible();
  const text = (await guide.getByRole("listitem").first().boundingBox())!;
  const picture = (await guide.getByRole("img", { name: "The sample study" }).boundingBox())!;
  expect(text.y + text.height).toBeLessThanOrEqual(picture.y);
  expect(picture.x).toBeGreaterThanOrEqual(0);
  expect(picture.x + picture.width).toBeLessThanOrEqual(390);
});
