import { expect, test } from "./fixtures";
import type { DesignVersion, DeploymentResponse } from "@annotinder/contracts";
import {
  answers,
  api,
  coderEmail,
  coders,
  fromExample,
  publicSwipe,
  question,
  signIn,
  swipeExample,
  userMenu,
} from "./helpers";

// A coder's session over time: stopping for good, another device, pausing, and a
// new design version while they code.

const SWIPE_QUESTION = "Is this headline good news or bad news?";

test("a coder stops for good and asks for their answers to be deleted; the researcher sees the request", async ({
  page,
  request,
}) => {
  const { study, link } = await swipeExample(request, page);
  const examples = (await coders(request, study.id)).map((c) => c.id);
  await page.goto(link);
  await question(page, SWIPE_QUESTION);
  await page.keyboard.press("ArrowLeft");
  // The next unit asks the same question: wait for the answer to be saved
  const own = async () =>
    (await answers(request, study.id)).filter((a) => !examples.includes(a.sessionId) && a.unitId !== null);
  await expect.poll(async () => (await own()).length).toBe(1);
  await userMenu(page, "Stop for good");
  await page.getByRole("dialog").getByRole("button", { name: "Stop for good" }).click();
  // The end screen opens the deletion link, to keep or to ask now
  await expect(page.getByText("You stopped this study")).toBeVisible();
  const deletion = page.getByRole("dialog", { name: "Your deletion link" });
  expect(await deletion.getByLabel("Deletion link").inputValue()).toContain(`/code/${study.publicId}/delete?key=`);
  await deletion.getByRole("checkbox", { name: "I want my answers deleted" }).check();
  await deletion.getByRole("button", { name: "Ask now" }).click();
  await expect(deletion.getByText("Your request was sent to the researchers.")).toBeVisible();

  const mine = (await coders(request, study.id)).filter((c) => !examples.includes(c.id));
  expect(mine).toHaveLength(1);
  expect(mine[0].ended?.outcome).toBe("quit");
  expect(mine[0].deletionRequest).toBeTruthy();
  // The answer given before stopping was saved
  expect(
    (await answers(request, study.id)).filter((a) => a.sessionId === mine[0].id && a.unitId !== null),
  ).toHaveLength(1);
});

test("a coder who joined by the link stops for good, and asks for deletion later on the deletion page", async ({
  request,
  browser,
}) => {
  const { study, link } = await publicSwipe(request);
  const coder = await (await browser.newContext()).newPage();
  await coder.goto(link);
  await question(coder, SWIPE_QUESTION);
  await coder.keyboard.press("ArrowRight");
  await expect.poll(async () => (await answers(request, study.id)).length).toBe(1);
  // Stop for now only says how to continue; stop for good ends the session
  await userMenu(coder, "Stop for now");
  await expect(coder.getByLabel("Continue link")).toHaveValue(/continue=/);
  await coder.getByRole("button", { name: "OK" }).click();
  await userMenu(coder, "Stop for good");
  await coder.getByRole("dialog").getByRole("button", { name: "Stop for good" }).click();
  await expect(coder.getByText("You stopped this study")).toBeVisible();
  const deletionLink = await coder.getByRole("textbox", { name: "Deletion link" }).inputValue();
  await coder.getByRole("button", { name: "Close" }).first().click();
  const [session] = await coders(request, study.id);
  expect(session.ended?.outcome).toBe("quit");
  expect(session.deletionRequest).toBeFalsy();

  // The deletion link works on any device, without the session
  const later = await (await browser.newContext()).newPage();
  await later.goto(deletionLink);
  await expect(later.getByRole("heading", { name: "Delete your answers" })).toBeVisible();
  await later.getByRole("checkbox", { name: "I want my answers deleted" }).check();
  await later.getByRole("button", { name: "Ask to delete my answers" }).click();
  await expect(later.getByRole("heading", { name: "Your request was sent to the researchers." })).toBeVisible();
  await expect.poll(async () => (await coders(request, study.id))[0].deletionRequest).toBeTruthy();
});

test("a signed-in person at a study without sign-in is told they take part anonymously, and starts by confirming", async ({
  request,
  browser,
}) => {
  const { study, link } = await publicSwipe(request);
  const visitor = await (await browser.newContext()).newPage();
  await signIn(visitor, "zoe");
  await visitor.goto(link);
  // Nothing is stored before Start
  await expect(visitor.getByRole("heading", { name: "You take part anonymously" })).toBeVisible();
  await expect(visitor.getByText(coderEmail("zoe"))).toBeVisible();
  expect(await coders(request, study.id)).toHaveLength(0);
  await visitor.getByRole("button", { name: "Start" }).click();
  await question(visitor, SWIPE_QUESTION);
  // The coder joined by the public link: not linked to the account
  const { coders: made } = await api<{ coders: { joinedBy: string; email?: string | null }[] }>(
    request,
    "GET",
    `/study/${study.id}/coders?details=true`,
  );
  expect(made).toMatchObject([{ joinedBy: "public" }]);
  expect(made[0].email ?? null).toBeNull();
});

test("a coder who joined by the link continues on another device with the continue link", async ({
  page,
  request,
  browser,
}) => {
  const { study, link } = await publicSwipe(request);
  const examples = (await coders(request, study.id)).map((c) => c.id);
  await page.goto(link);
  await question(page, SWIPE_QUESTION);
  await page.keyboard.press("ArrowRight");
  await question(page, SWIPE_QUESTION);
  await page.getByRole("button", { name: "Continue on another device" }).click();
  const continueLink = await page.getByLabel("Continue link").inputValue();
  expect(continueLink).toContain("continue=");
  expect(continueLink).not.toContain("link=");

  const phone = await (await browser.newContext()).newPage();
  await phone.goto(continueLink);
  await question(phone, SWIPE_QUESTION);
  await expect(phone).not.toHaveURL(/continue=/);
  await phone.keyboard.press("ArrowRight");
  await question(phone, SWIPE_QUESTION);
  await phone.getByRole("button", { name: "Continue on another device" }).click();
  await expect(phone.getByText("This study is open on 2 devices")).toBeVisible();
  await expect
    .poll(async () => (await coders(request, study.id)).filter((c) => !examples.includes(c.id)).length)
    .toBe(1);
  await expect
    .poll(
      async () =>
        (await answers(request, study.id)).filter((a) => !examples.includes(a.sessionId) && a.unitId !== null).length,
    )
    .toBe(2);
});

test("pausing: a working coder sees at once that the study is paused; new coders can't start; resume", async ({
  page,
  request,
  browser,
}) => {
  const { study, link } = await fromExample(request, "survey-annotations");
  await page.goto(link);
  await page.getByRole("button", { name: "I confirm", exact: true }).click();
  await page.getByRole("button", { name: /18 to 29/ }).click();
  await page.getByRole("button", { name: /Quite/ }).first().click();
  await question(page, "What is this headline about?");

  const deployment = await api<DeploymentResponse>(request, "GET", `/study/${study.id}/deployment`);
  const pause = (active: boolean) =>
    api(request, "PUT", `/study/${study.id}/deployment`, { designVersionId: deployment.designVersionId, active });
  await pause(false);

  // The live update tells the coder at once
  await expect(page.getByText("This study is paused")).toBeVisible();

  const newcomer = await (await browser.newContext()).newPage();
  await newcomer.goto(link);
  await expect(newcomer.getByText("This study is paused")).toBeVisible();

  // Resuming reaches the coder at once too
  await pause(true);
  await question(page, "What is this headline about?");
});

test("the time to finish: the coder is told when it ends and what is left; after it, time's up", async ({
  request,
  browser,
}) => {
  const { study, link } = await publicSwipe(request);
  const limits = (limits: object) => api(request, "PUT", `/study/${study.id}`, { name: study.name, ...limits });
  await limits({ finishMinutes: (3 * 24 + 1) * 60 });
  const coder = await (await browser.newContext()).newPage();
  await coder.goto(link);
  await question(coder, SWIPE_QUESTION);
  await expect(coder.getByText(/^Please finish by/)).toBeVisible();
  await coder.getByRole("button", { name: "User menu" }).click();
  await expect(coder.getByText("3 days left")).toBeVisible();
  await coder.keyboard.press("Escape");

  // The date to finish before has passed: the coder sees it at once
  await limits({ finishBy: new Date(Date.now() - 60_000) });
  await expect(coder.getByText("Time's up")).toBeVisible();
  // More time: coding goes on
  await limits({ finishBy: null });
  await question(coder, SWIPE_QUESTION);
});

test("a new design version while coding: the coder continues on the new version", async ({ page, request }) => {
  const { study, link } = await fromExample(request, "survey-annotations");
  await page.goto(link);
  await page.getByRole("button", { name: "I confirm", exact: true }).click();
  await page.getByRole("button", { name: /18 to 29/ }).click();
  await page.getByRole("button", { name: /Quite/ }).first().click();
  await question(page, "What is this headline about?");
  await page.getByRole("button", { name: /Economy/ }).click();
  await question(page, "How relevant is this news to you personally?");

  // The researcher rewords a question and publishes
  const deployment = await api<DeploymentResponse>(request, "GET", `/study/${study.id}/deployment`);
  const codebook = await api<DesignVersion>(request, "GET", `/study/${study.id}/design/${deployment.designVersionId}`);
  const items = JSON.parse(
    JSON.stringify(codebook.items).replace(
      "How relevant is this news to you personally?",
      "How relevant is this news for you?",
    ),
  );
  const next = await api<DesignVersion>(request, "POST", `/study/${study.id}/design`, { note: "v2", items });
  await api(request, "PUT", `/study/${study.id}/deployment`, { designVersionId: next.id, active: true });

  // The live update loads the new version, back on the same unit at the same question
  await question(page, "How relevant is this news for you?");
  await page.getByRole("button", { name: /Quite/ }).click();
  await question(page, "What is this headline about?");
  await expect
    .poll(
      async () =>
        (await answers(request, study.id)).filter((a) => a.variable === "relevance" && a.designVersionId === next.id)
          .length,
    )
    .toBe(1);
});
