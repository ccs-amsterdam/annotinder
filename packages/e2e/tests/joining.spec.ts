import { test, expect } from "./fixtures";
import { addCoders, api, coderEmail, fromExample, signIn } from "./helpers";
import type { Page } from "@playwright/test";
import type { CoderResponse } from "@annotinder/contracts";

// Joining a team's study (docs/coder-identity.md §5): the join screen,
// self sign-up on the study's link, a coder's claim link (also opened as
// the study's link), leaving, the
// connections it makes, and a researcher on their own study's link.

/** The join screen: what joining shares, and Join. */
async function joinScreen(page: Page) {
  await expect(
    page.getByText("To join, you and the researchers will see each other's name and email address."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Join", exact: true }).click();
}

/** Gives the development user the study's ADMIN role (studies made with development headers have no roles), as its contact person. */
async function withResearcher(request: Parameters<typeof api>[0], study: { id: number; name: string }) {
  await api(request, "PUT", `/study/${study.id}/users`, { users: [{ email: "dev@example.com", role: "ADMIN" }] });
  const [dev] = await api<{ userId: number }[]>(request, "GET", `/study/${study.id}/users`);
  await api(request, "PUT", `/study/${study.id}`, { name: study.name, contactUserId: dev!.userId });
}

const codersOf = async (request: Parameters<typeof api>[0], studyId: number) =>
  (await api<{ coders: CoderResponse[] }>(request, "GET", `/study/${studyId}/coders?details=true`)).coders;

test("anyone with the link can join a team, once the researchers allow it", async ({ page, request, browser }) => {
  const { study, link } = await fromExample(request, "swipe-sentiment");
  const eve = await (await browser.newContext()).newPage();
  await signIn(eve, "eve");
  await eve.goto(link);
  await expect(eve.getByText("This email address has no access to this study")).toBeVisible();

  // The Coders page's setup: anyone with the link can join
  await page.goto(`/research/studies/${study.id}/coders`);
  await page.getByRole("button", { name: /^(Set up|Change setup)$/ }).click();
  const setup = page.getByRole("dialog", { name: "Set up the coders" });
  await setup.getByRole("radio", { name: "Anyone with the link" }).check();
  await setup.getByRole("radio", { name: "I assign them" }).check();
  await setup.getByRole("button", { name: "Save", exact: true }).click();
  await expect
    .poll(async () => (await api<{ selfSignUp: unknown }>(request, "GET", `/study/${study.id}`)).selfSignUp)
    .toEqual({
      emailDomain: null,
    });

  // A draft: coders get it when the researchers deploy
  await expect(page.getByText("Saved as a draft: coders get it when you deploy.")).toBeVisible();
  await eve.goto(link);
  await expect(eve.getByText("This email address has no access to this study")).toBeVisible();
  await page.getByRole("navigation", { name: "Study" }).getByRole("button", { name: "Deploy changes" }).click();
  await expect(page.getByRole("main").getByText("Coders setup", { exact: true })).toBeVisible();
  await page.getByRole("main").getByRole("button", { name: "Deploy", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Deployed" })).toBeVisible();

  // The researchers assign units: Eve joins, without units yet
  await eve.goto(link);
  await joinScreen(eve);
  await expect(eve.getByText("You've joined")).toBeVisible();
  const joined = (await codersOf(request, study.id)).find((c) => c.email === "eve@example.org");
  expect(joined).toMatchObject({ joinedBy: "signed_up" });
  await page.goto(`/research/studies/${study.id}/coders`);
  await expect(page.getByRole("table", { name: "Coders" }).getByText("Signed up")).toBeVisible();
});

test("a claim link makes whoever signs in through it the coder", async ({ page, request, browser }) => {
  const { study } = await fromExample(request, "swipe-sentiment");
  const zoe = (await addCoders(request, study.id, ["zoe"])).zoe!;
  await page.goto(`/research/studies/${study.id}/coders`);
  await page.getByRole("button", { name: /^Actions for zoe/ }).click();
  await page.getByRole("menuitem", { name: "Copy claim link…" }).click();
  const dialog = page.getByRole("dialog", { name: /Claim link for zoe/ });
  await dialog.getByRole("button", { name: "Make link" }).click();
  const claimLink = await dialog.getByLabel("Claim link").inputValue();
  expect(claimLink).toContain(`/code/${study.publicId}/join?key=`);

  // Zoe signs in with another account than the address the researchers had. Opened as a study link
  // (as a personal link from before is), it goes to the claim link's page
  const coder = await (await browser.newContext()).newPage();
  const token = new URL(claimLink).searchParams.get("key")!;
  await coder.goto(`/code/${study.publicId}?link=${encodeURIComponent(token)}`);
  await expect(coder).toHaveURL(new RegExp(`/code/${study.publicId}/join\\?key=`));
  await coder.getByRole("button", { name: "Sign in" }).waitFor();
  await signIn(coder, "zoe.home");
  await coder.reload();
  await joinScreen(coder);
  await expect(coder).toHaveURL(new RegExp(`/code/${study.publicId}\\?link=`));
  await expect
    .poll(async () => (await codersOf(request, study.id)).find((c) => c.coder === zoe)?.email)
    .toBe("zoe.home@example.org");
  // She is the coder now, without units of her own yet
  await expect(coder.getByText("You've joined")).toBeVisible();

  // The link worked once
  await coder.goto(claimLink);
  await expect(coder.getByText("This link doesn't work")).toBeVisible();
});

test("an added coder joins on the join screen, and can leave; researchers see them by name only while they share a study", async ({
  page,
  request,
  browser,
}) => {
  const { study, link } = await fromExample(request, "swipe-sentiment");
  await withResearcher(request, study);
  await addCoders(request, study.id, ["kim"]);
  const kim = await (await browser.newContext()).newPage();
  await signIn(kim, "kim");

  // The join screen: the study's researchers; Not now stores nothing
  await kim.goto(link);
  await expect(kim.getByText("dev@example.com")).toBeVisible();
  await expect(kim.getByText(/Contact person/)).toBeVisible();
  await kim.getByRole("button", { name: "Not now" }).click();
  await expect(kim).toHaveURL(/\/code$/);
  await page.goto(`/research/studies/${study.id}/coders`);
  const table = page.getByRole("table", { name: "Coders" });
  await expect(table.getByRole("row", { name: /kim/ }).getByText("Invited")).toBeVisible();

  await kim.goto(link);
  await joinScreen(kim);
  await expect(kim.getByText("You've joined")).toBeVisible();
  await page.reload();
  await expect(table.getByRole("row", { name: /kim/ }).getByText("Added by you")).toBeVisible();

  // The researcher's connections: Kim by name and address, with a tag
  await page.goto("/research/connections");
  await expect(page.getByText(coderEmail("kim"))).toBeVisible();
  const tag = page.getByLabel(/Add a tag for kim/);
  await tag.fill("reliable");
  await tag.press("Enter");
  await expect(page.getByRole("button", { name: "Remove tag reliable" })).toBeVisible();
  await page.getByRole("button", { name: "reliable", exact: true }).click();
  await expect(page.getByText(coderEmail("kim"))).toBeVisible();

  // Kim leaves on her Code page
  await kim.goto("/code");
  await kim.getByRole("button", { name: "Leave", exact: true }).click();
  await kim.getByRole("dialog").getByRole("button", { name: "Leave", exact: true }).click();
  await expect(kim.getByText("Left", { exact: true })).toBeVisible();
  await page.goto(`/research/studies/${study.id}/coders`);
  await expect(table.getByRole("row", { name: /kim/ }).getByText("Left")).toBeVisible();
  await kim.goto(link);
  await expect(kim.getByText("You left this study")).toBeVisible();

  // No shared study now: the researcher sees a user id, until Kim shows her details always
  await page.goto("/research/connections");
  await expect(page.getByText(/^User \d+$/)).toBeVisible();
  await expect(page.getByText(coderEmail("kim"))).toHaveCount(0);
  await kim.goto("/code");
  await kim.getByRole("tab", { name: "Team settings" }).click();
  await kim.getByLabel("always").check();
  await expect(kim.getByLabel("always")).toBeChecked();
  await page.reload();
  await expect(page.getByText(coderEmail("kim"))).toBeVisible();
});

test("a researcher on their own team study's link joins as a coder or previews", async ({ request, browser }) => {
  const { study, link } = await fromExample(request, "swipe-sentiment");
  await withResearcher(request, study);
  const researcher = await (await browser.newContext()).newPage();
  await signInAs(researcher, "dev@example.com");
  await researcher.goto(link);
  await expect(researcher.getByRole("heading", { name: "You're a researcher on this study" })).toBeVisible();
  await researcher.getByRole("button", { name: "Preview" }).click();
  await expect(researcher).toHaveURL(new RegExp(`/research/studies/${study.id}/preview`));

  await researcher.goto(link);
  await researcher.getByRole("button", { name: "Join as a coder" }).click();
  await expect(researcher.getByText("You've joined")).toBeVisible();
  expect((await codersOf(request, study.id)).find((c) => c.email === "dev@example.com")).toMatchObject({
    joinedBy: "signed_up",
  });
});

/** Signs the page's browser in with this address (the test server's development login). */
async function signInAs(page: Page, email: string) {
  const res = await page.request.post("/api/auth/dev-login", {
    headers: { "x-annotinder": "1", "content-type": "application/json" },
    data: JSON.stringify({ email }),
  });
  expect(res.ok()).toBe(true);
}
