import { readdirSync } from "node:fs";
import { expect, test } from "./fixtures";
import { fromExample } from "./helpers";

// Every example study (packages/server/examples): made, each of its pages
// opened, and, where coders join by the link, its link started, without an error.

const EXAMPLES = readdirSync(new URL("../../server/examples", import.meta.url))
  .filter((f) => f.endsWith(".json"))
  .map((f) => f.replace(/\.json$/, ""));
const PAGES = ["overview", "design", "units", "coders", "deploy", "links", "results", "settings"];

for (const example of EXAMPLES) {
  test(`the example ${example} opens on every page, and its link starts`, async ({ page, request }) => {
    const { study, link } = await fromExample(request, example);
    const crashed = page.getByText("Something went wrong");
    for (const slug of PAGES) {
      await page.goto(`/research/studies/${study.id}/${slug}`);
      await expect(page.getByRole("main")).not.toBeEmpty();
      await page.waitForTimeout(500);
      await expect(crashed, `${slug} page`).toHaveCount(0);
    }
    // Coders who sign in: their coding is tested with the swipe example elsewhere
    if (study.join?.signIn) return;
    await page.goto(link);
    await expect(page.getByRole("button").first()).toBeVisible();
    await page.waitForTimeout(500);
    await expect(crashed, "coding screen").toHaveCount(0);
  });
}
