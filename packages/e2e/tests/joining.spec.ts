import { test, expect } from "./fixtures";
import { addCoders, api, fromExample, signIn } from "./helpers";
import type { CoderResponse } from "@annotinder/contracts";

// Joining a team without being added by address (docs/coder-identity.md
// §5): self sign-up on the study's link, and a coder's claim link.

const codersOf = async (request: Parameters<typeof api>[0], studyId: number) =>
  (await api<{ coders: CoderResponse[] }>(request, "GET", `/study/${studyId}/coders?details=true`)).coders;

test("anyone with the link can join a team, once the researchers allow it", async ({ page, request, browser }) => {
  const { study, link } = await fromExample(request, "swipe-sentiment");
  const eve = await (await browser.newContext()).newPage();
  await signIn(eve, "eve");
  await eve.goto(link);
  await expect(eve.getByText("This email address has no access to this study")).toBeVisible();

  await page.goto(`/research/studies/${study.id}/settings`);
  await page.getByLabel("Anyone with the link can join").check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect
    .poll(async () => (await api<{ selfSignUp: unknown }>(request, "GET", `/study/${study.id}`)).selfSignUp)
    .toEqual({
      emailDomain: null,
    });

  // The researchers assign units: Eve has joined, without units yet
  await eve.goto(link);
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

  // Zoe signs in with another account than the address the researchers had
  const coder = await (await browser.newContext()).newPage();
  await coder.goto(claimLink);
  await coder.getByRole("button", { name: "Sign in" }).waitFor();
  await signIn(coder, "zoe.home");
  await coder.reload();
  await expect(coder.getByRole("heading", { name: /You're joining .* as a coder/ })).toBeVisible();
  await coder.getByRole("button", { name: "Join" }).click();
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
