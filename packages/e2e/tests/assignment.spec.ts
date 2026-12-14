import { expect, test } from "./fixtures";
import type { StudyResponse, UnitResponse } from "@annotinder/contracts";
import {
  addCoders,
  answers,
  api,
  coderIds,
  deployDesign,
  list,
  question,
  setPerCoder,
  signIn,
  studyLink,
} from "./helpers";

// Who gets which units (docs/architecture.md §6):
// the Coders page shows the coders of the units' coder_set, and a
// form makes it from the study's signed-in coders;
// Random groups whose groups link condition sets give each session the
// units of its group's set (condition_set); a loop shows one part (part_set).

const loop = (overlap?: unknown) => ({
  type: "unit_loop",
  id: "loop_1",
  units: overlap ? { overlap } : {},
  children: [
    { type: "layout", template: "$unit.text" },
    {
      type: "question",
      name: "topic",
      variable: { type: "nominal", question: "Topic?", options: [{ value: "politics" }, { value: "other" }] },
    },
  ],
});

/**
 * A study with a unit per text, and role columns: per column, per text its
 * value (texts without one: none). A coder set's values are made coders
 * (who sign in) first.
 */
async function studyWithSets(
  request: Parameters<typeof api>[0],
  name: string,
  texts: string[],
  columns: Record<string, Record<string, string>>,
): Promise<{ study: StudyResponse; units: UnitResponse[]; ids: Record<string, string> }> {
  const study = await api<StudyResponse>(request, "POST", "/study", { name });
  let coderIds: Record<string, string> = {};
  const units = await api<UnitResponse[]>(request, "POST", `/study/${study.id}/units`, {
    units: texts.map((text, i) => ({ externalId: `u${i + 1}`, data: { text } })),
  });
  for (const [column, cells] of Object.entries(columns)) {
    const bySet = new Map<string, number[]>();
    for (const unit of units) {
      const value = cells[String(unit.data.text)];
      if (value) bySet.set(value, [...(bySet.get(value) ?? []), unit.id]);
    }
    // A coder set holds the coders' ids: made first, each to get the units of their set
    if (column === "coder_set") await setPerCoder(request, study.id);
    if (column === "coder_set") coderIds = await addCoders(request, study.id, [...bySet.keys()]);
    const named = (name: string) => (column === "coder_set" && coderIds[name]) || name;
    await api(request, "PUT", `/study/${study.id}/sets/${column}`, {
      sets: [...bySet].map(([name, unitIds]) => ({ name: named(name), unitIds })),
    });
  }
  return { study, units, ids: coderIds };
}

/** A study whose units are in one role column: per text its value. */
async function studyWithColumn(
  request: Parameters<typeof api>[0],
  name: string,
  column: string,
  cells: Record<string, string>,
): Promise<StudyResponse> {
  return (await studyWithSets(request, name, Object.keys(cells), { [column]: cells })).study;
}

type Groups = { name: string; sets: { name: string; unitIds: number[]; ordered?: boolean }[] }[];

test("the coders show; A set per coder makes the coder set anew, keeping the test units; one link", async ({
  page,
  request,
}) => {
  const { study, units } = await studyWithSets(request, "Two coders", ["Anna's text", "Bob's text", "Shared text"], {
    coder_set: { "Anna's text": "anna", "Bob's text": "bob" },
    test_set: { "Shared text": "overlap" },
  });
  await api(request, "POST", `/study/${study.id}/design`, {
    items: [loop()],
  });

  await page.goto(`/research/studies/${study.id}/coders`);

  // The form starts with the study's coders; three new coders replace them, two per unit
  const form = page.getByRole("region", { name: "A set per coder" });
  const coders = form.getByRole("textbox");
  await expect(coders).toHaveValue(/anna@/);
  await coders.fill("carla@uni.nl, carla\ncarla@uni.nl");
  await expect(form.getByText("Line 2: Another coder has this email address")).toBeVisible();
  await expect(form.getByRole("button", { name: "Save the sets" })).toBeDisabled();
  await coders.fill("carla@uni.nl, carla\ndave@uni.nl, dave\nemma@uni.nl, emma");
  await expect(form.getByText("3 coders, 3 new")).toBeVisible();
  await form.getByRole("spinbutton", { name: "Coders per unit" }).fill("2");
  // The current test units are shown, and kept
  await expect(form.getByRole("spinbutton", { name: "Units everyone codes" })).toHaveValue("1");
  await expect(form.getByRole("spinbutton", { name: "Units everyone codes" })).toBeDisabled();
  await form.getByRole("button", { name: "Save the sets" }).click();
  await expect(form.getByText("Saved; deploy to apply it.")).toBeVisible();
  // The overlap unit is still the test unit, and in no coder's set
  const groups = await api<Groups>(request, "GET", `/study/${study.id}/sets`);
  const shared = units.find((u) => u.data.text === "Shared text")!.id;
  expect(groups.find((g) => g.name === "test_set")!.sets).toMatchObject([{ name: "overlap", unitIds: [shared] }]);
  const coderSet = groups.find((g) => g.name === "coder_set")!;
  // The coder set holds the coders' ids
  const named = await coderIds(request, study.id);
  expect(coderSet.sets.map((s) => s.name).sort()).toEqual([named.carla, named.dave, named.emma].sort());
  expect(coderSet.sets.flatMap((s) => s.unitIds)).not.toContain(shared);

  // Deployed: the study's one link on the Links page
  await page.getByRole("navigation", { name: "Study" }).getByRole("button", { name: "Deploy", exact: true }).click();
  await page.getByRole("main").getByRole("button", { name: "Deploy", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Deployed" })).toBeVisible();
  await page.getByRole("button", { name: "Links", exact: true }).click();
  await expect(page.getByRole("cell", { name: "Open link", exact: true })).toBeVisible();
  expect(await list(request, `/study/${study.id}/links`)).toHaveLength(1);
});

test("A set per coder draws test units when they aren't kept", async ({ page, request }) => {
  const texts = ["One", "Two", "Three", "Four", "Five", "Six"];
  const { study } = await studyWithSets(request, "Redistribute tests", texts, {});
  await setPerCoder(request, study.id);
  await api(request, "POST", `/study/${study.id}/design`, {
    items: [loop()],
  });
  await page.goto(`/research/studies/${study.id}/coders`);
  const form = page.getByRole("region", { name: "A set per coder" });
  await form.getByRole("textbox").fill("anna@uni.nl, anna\nbob@uni.nl, bob");
  await form.getByLabel("Keep the current test units").uncheck();
  await form.getByRole("spinbutton", { name: "Units everyone codes" }).fill("2");
  await form.getByRole("spinbutton", { name: "Gold units" }).fill("1");
  await form.getByRole("button", { name: "Save the sets" }).click();
  await expect(form.getByText("Saved; deploy to apply it.")).toBeVisible();

  const groups = await api<Groups>(request, "GET", `/study/${study.id}/sets`);
  const tests = groups.find((g) => g.name === "test_set")!.sets;
  expect(tests.map((s) => [s.name, s.unitIds.length]).sort()).toEqual([
    ["gold", 1],
    ["overlap", 2],
  ]);
  // The coders divide the other three units
  const coded = groups.find((g) => g.name === "coder_set")!.sets.flatMap((s) => s.unitIds);
  expect(new Set(coded).size).toBe(3);
  for (const id of tests.flatMap((s) => s.unitIds)) expect(coded).not.toContain(id);
});

test("Random groups linked to condition sets: balanced, each session codes its condition's units", async ({
  request,
  browser,
}) => {
  const study = await studyWithColumn(request, "Framing", "condition_set", {
    "Calm report": "control",
    "Alarming report": "experiment",
  });
  await deployDesign(request, study.id, {
    items: [
      {
        type: "experiment",
        name: "framing",
        variable: {
          type: "experiment",
          draw: "balanced",
          options: [
            { value: "control", units: "control" },
            { value: "experiment", units: "experiment" },
          ],
        },
      },
      loop(),
    ],
  });
  const links = await list<{ secret: string }>(request, `/study/${study.id}/links`);
  expect(links).toHaveLength(1);

  // Two sessions on the one link: one of each condition, each with only its own unit
  const seen: string[] = [];
  for (let i = 0; i < 2; i++) {
    const coder = await (await browser.newContext()).newPage();
    await coder.goto(`/code/${study.publicId}?link=${links[0].secret}`);
    await question(coder, "Topic?");
    const text = (await coder
      .getByText(/report/)
      .first()
      .textContent())!.trim();
    seen.push(text);
    await coder.getByRole("button", { name: /politics/ }).click();
    await expect(coder.getByText(/completed|Thank you/i).first()).toBeVisible();
  }
  expect(seen.sort()).toEqual(["Alarming report", "Calm report"]);
});

test("an experiment whose condition is a URL parameter's value selects that condition's units", async ({
  request,
  browser,
}) => {
  const study = await studyWithColumn(request, "Framing by link", "condition_set", {
    "Calm report": "control",
    "Alarming report": "experiment",
  });
  await deployDesign(request, study.id, {
    session: {
      urlParams: [{ name: "framing_arm", param: "arm", values: [{ value: "control" }, { value: "experiment" }] }],
    },
    items: [
      {
        type: "experiment",
        name: "framing",
        variable: {
          type: "experiment",
          draw: "balanced",
          param: "framing_arm",
          options: [
            { value: "control", units: "control" },
            { value: "experiment", units: "experiment" },
          ],
        },
      },
      loop(),
    ],
  });
  const [link] = await list<{ secret: string }>(request, `/study/${study.id}/links`);

  // The same condition every time: the link's
  for (const [arm, text, other] of [
    ["experiment", "Alarming report", "Calm report"],
    ["experiment", "Alarming report", "Calm report"],
    ["control", "Calm report", "Alarming report"],
  ]) {
    const coder = await (await browser.newContext()).newPage();
    await coder.goto(`/code/${study.publicId}?link=${link.secret}&arm=${arm}`);
    await question(coder, "Topic?");
    await expect(coder.getByText(text)).toBeVisible();
    await expect(coder.getByText(other)).toHaveCount(0);
  }
});

test("two loops each show one part: first the pre units, then the post units", async ({ request, browser }) => {
  const study = await studyWithColumn(request, "Pre and post", "part_set", {
    "Before text": "pre",
    "After text": "post",
  });
  const filtered = (part: string, name: string, text: string) => ({
    ...loop(),
    id: part === "pre" ? "loop_1" : "loop_2",
    label: name,
    units: { part },
    children: [
      loop().children[0],
      {
        type: "question",
        name,
        variable: { type: "nominal", question: text, options: [{ value: "yes" }, { value: "no" }] },
      },
    ],
  });
  await deployDesign(request, study.id, {
    items: [filtered("pre", "before", "Before?"), filtered("post", "after", "After?")],
  });
  const link = await studyLink(request, study);

  const coder = await (await browser.newContext()).newPage();
  await coder.goto(link);
  await question(coder, "Before?");
  await expect(coder.getByText("Before text")).toBeVisible();
  await coder.getByRole("button", { name: /yes/ }).click();
  await question(coder, "After?");
  await expect(coder.getByText("After text")).toBeVisible();
  await expect(coder.getByText("Before text")).toHaveCount(0);
});

test("a loop's part, chosen in the editor from the part set's values", async ({ page, request }) => {
  const study = await studyWithColumn(request, "Choose a part", "part_set", {
    "Before text": "pre",
    "After text": "post",
  });
  await api(request, "POST", `/study/${study.id}/design`, { items: [loop()] });
  await page.goto(`/research/studies/${study.id}/design`);
  await page
    .getByRole("button", { name: /^Unit block/ })
    .first()
    .click();
  const part = page.getByLabel("Part", { exact: true });
  await expect(part).toHaveValue("");
  await part.selectOption("post");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect
    .poll(async () => {
      const versions = await list<{ id: number }>(request, `/study/${study.id}/design`);
      const latest = await api<{ items: { units?: unknown }[] }>(
        request,
        "GET",
        `/study/${study.id}/design/${versions[versions.length - 1].id}`,
      );
      return latest.items[0].units;
    })
    .toEqual({ part: "post" });
});

test("uploading units with role columns makes them, shown with their values", async ({ page, request }) => {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "Set column upload" });
  await setPerCoder(request, study.id);
  await addCoders(request, study.id, ["anna", "bob"]);
  await page.goto(`/research/studies/${study.id}/units`);
  await page.getByRole("button", { name: /Upload CSV/ }).click();
  // A coder set names the study's signed-in coders only: a file with another coder isn't uploaded
  await page.locator("input[type=file]").setInputFiles({
    name: "unknown.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("id,text,coder_set\nu1,First,anna@example.org\nu2,Second,carl\n"),
  });
  await expect(page.getByText(/without a coder in this study: carl\./)).toBeVisible();
  await expect(page.getByRole("button", { name: /Upload 2 units/ })).toBeDisabled();
  await page.getByRole("button", { name: "Choose another file" }).click();
  await page.locator("input[type=file]").setInputFiles({
    name: "units.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "id,text,coder_set,test_set\nu1,First,anna@example.org,\nu2,Second,bob@example.org,\nu3,Third,anna@example.org;bob@example.org,\nu4,Fourth,,overlap\n",
    ),
  });
  // Columns named like a role column are that column
  await expect(page.getByLabel("Role of coder_set")).toHaveValue("coder_set");
  await expect(page.getByLabel("Role of test_set")).toHaveValue("test_set");
  await page.getByRole("button", { name: /Use column names/ }).click();
  await page.getByRole("button", { name: /Upload 4 units/ }).click();
  await expect(page.getByRole("button", { name: /^anna 2$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^bob 2$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^overlap 1$/ })).toBeVisible();
  // The table has the role column once (its cells, under its label), not again as a field
  await expect(page.getByRole("cell", { name: "Coder set", exact: true })).toHaveCount(1);
  await expect(page.getByRole("cell", { name: "coder_set", exact: true })).toHaveCount(0);
  await expect(page.getByRole("cell", { name: /^(anna;bob|bob;anna)$/ })).toBeVisible();
});

test("the preview runs as a coder picked above it", async ({ page, request }) => {
  const study = await studyWithColumn(request, "Preview as", "coder_set", {
    "Anna's text": "anna",
    "Bob's text": "bob",
  });
  await api(request, "POST", `/study/${study.id}/design`, {
    items: [loop()],
  });
  await page.goto(`/research/studies/${study.id}/overview`);
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await page.getByLabel("Preview as coder").selectOption({ label: "anna" });
  await expect(page.getByText("Anna's text")).toBeVisible();
  await page.getByLabel("Preview as coder").selectOption({ label: "bob" });
  await expect(page.getByText("Bob's text")).toBeVisible();
});

test("dividing units again keeps the units coders already coded", async ({ page, request, browser }) => {
  const study = await studyWithColumn(request, "Redistribute", "coder_set", {
    "Anna's text": "anna",
    "Bob's text": "bob",
  });
  await deployDesign(request, study.id, {
    items: [loop()],
  });
  // Anna codes her unit
  const anna = await (await browser.newContext()).newPage();
  await signIn(anna, "anna");
  await anna.goto(await studyLink(request, study));
  await question(anna, "Topic?");
  await anna.getByRole("button", { name: /politics/ }).click();
  await expect
    .poll(
      async () =>
        (await api<{ coders: { coded: number[] }[] }>(request, "GET", `/study/${study.id}/coders/units`)).coders[0]
          ?.coded.length,
    )
    .toBe(1);

  await page.goto(`/research/studies/${study.id}/coders`);
  // A third coder joins anna and bob
  const form = page.getByRole("region", { name: "A set per coder" });
  const coders = form.getByRole("textbox");
  await coders.fill(`${await coders.inputValue()}\ncarla@uni.nl, carla`);
  await expect(form.getByText(/coders keep the 1 units they coded/)).toBeVisible();
  await form.getByRole("button", { name: "Save the sets" }).click();
  await expect(form.getByText("Saved; deploy to apply it.")).toBeVisible();
  const groups = await api<{ name: string; sets: { name: string; unitIds: number[] }[] }[]>(
    request,
    "GET",
    `/study/${study.id}/sets`,
  );
  // Anna's text is the first unit (u1)
  const units = await list<{ id: number; externalId: string }>(request, `/study/${study.id}/units`);
  const annaUnit = units.find((u) => u.externalId === "u1")!.id;
  const column = groups.find((g) => g.name === "coder_set")!;
  const named = await coderIds(request, study.id);
  expect(column.sets.find((s) => s.name === named.anna)!.unitIds).toContain(annaUnit);
});

test("how coders join isn't chosen in a study made through the API: the design doesn't ask; a set per coder needs sign-in", async ({
  page,
  request,
}) => {
  const study = await api<StudyResponse>(request, "POST", "/study", { name: "No coder set yet" });
  await api(request, "POST", `/study/${study.id}/units`, { units: [{ externalId: "u1", data: { text: "A text" } }] });
  await page.goto(`/research/studies/${study.id}/design`);
  await expect(page.getByText("Start", { exact: true })).toBeVisible();
  await expect(page.getByText(/how coders join/i)).toHaveCount(0);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByText("not chosen yet")).toBeVisible();
  const distribution = page.getByRole("dialog", { name: "How coders get units" });
  const changeDistribution = () =>
    page.locator("[data-guide=distribution]").getByRole("button", { name: "Change" }).click();
  // By a link: a set per coder isn't offered
  await page.getByRole("button", { name: "Choose" }).click();
  await page.getByRole("radio", { name: /^By a link, without signing in/ }).check();
  await page.getByRole("button", { name: "Save" }).click();
  await changeDistribution();
  await expect(distribution.getByRole("radio", { name: /^A set per coder/ })).toBeDisabled();
  await distribution.getByRole("button", { name: "Cancel" }).click();
  // Signed in: it is, and the Coders page then has the form that makes the sets
  await page.locator("[data-guide=who-codes]").getByRole("button", { name: "Change" }).click();
  await page.getByRole("radio", { name: /^Sign in by email/ }).check();
  await page.getByRole("button", { name: "Save" }).click();
  await changeDistribution();
  await distribution.getByRole("radio", { name: /^A set per coder/ }).check();
  await distribution.getByRole("button", { name: "Save" }).click();
  await page.getByRole("button", { name: "Coders", exact: true }).click();
  await expect(page.getByRole("region", { name: "A set per coder" })).toBeVisible();
});

test("the Units page creates special sets: a part set anew (asking first), units without a value assigned, a test set", async ({
  page,
  request,
}) => {
  const texts = ["One", "Two", "Three", "Four", "Five", "Six"];
  const { study } = await studyWithSets(request, "Special sets", texts, {
    coder_set: { One: "anna", Two: "bob" },
    part_set: { One: "pre" },
    test_set: { Six: "overlap" },
  });
  const sets = async (column: string) =>
    (await api<Groups>(request, "GET", `/study/${study.id}/sets`)).find((g) => g.name === column)?.sets ?? [];
  await page.goto(`/research/studies/${study.id}/units`);
  const create = async (label: string) => {
    await page.getByRole("button", { name: "Create special set…" }).click();
    await page.getByRole("menuitem", { name: new RegExp(`^${label}`) }).click();
  };

  // A part set exists: making it anew asks before overwriting
  await create("Part set");
  await expect(page.getByText("The units have a part set")).toBeVisible();
  await expect(page.getByText("4 units have no value and aren't test units.")).toBeVisible();
  await page.getByLabel("Names").fill("pre\npost");
  await page.getByRole("button", { name: "Make the part set with 2 values" }).click();
  await expect(page.getByText("The part set exists (pre): overwrite it?")).toBeVisible();
  await page.getByRole("button", { name: "Overwrite" }).click();
  // The panel closes once the saved sets are read again: wait for it, or its closing closes the next one
  await expect(page.getByRole("button", { name: /^(Make the part set|Creating)/ })).toHaveCount(0);
  await expect
    .poll(async () => (await sets("part_set")).map((s) => [s.name, s.unitIds.length]).sort())
    .toEqual([
      ["post", 3],
      ["pre", 3],
    ]);

  // Now every unit has a part: nothing to assign
  // (right after a save the page may still redraw once and close a panel just opened: open it again)
  await expect(async () => {
    if ((await page.getByLabel(/Assign units without a value/).count()) === 0) await create("Part set");
    await expect(page.getByText(/Every unit has a value or is a test unit/)).toBeVisible({ timeout: 2000 });
    await expect(page.getByLabel(/Assign units without a value/)).toBeDisabled({ timeout: 1000 });
    await page.getByRole("button", { name: "Cancel" }).click({ timeout: 1000 });
  }).toPass();

  // The coder set is made on the Coders page (A set per coder)
  await create("Coder set");
  await expect(page).toHaveURL(/\/coders$/);
  await page.getByRole("navigation", { name: "Study" }).getByRole("button", { name: "Units", exact: true }).click();

  // A test set exists: drawn anew after asking; practice units in order
  await create("Test set");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Units everyone codes")).toHaveValue("1");
  await dialog.getByLabel("Practice units").fill("2");
  await dialog.getByRole("button", { name: "Make the test set" }).click();
  await expect(dialog.getByText(/The test set exists \(1 overlap\): overwrite it\?/)).toBeVisible();
  await dialog.getByRole("button", { name: "Overwrite" }).click();
  await expect(dialog).toBeHidden();
  await expect
    .poll(async () => (await sets("test_set")).map((s) => [s.name, s.unitIds.length, s.ordered]).sort())
    .toEqual([
      ["overlap", 1, false],
      ["practice", 2, true],
    ]);
  await expect(page.getByRole("cell", { name: "practice#2" })).toBeVisible();
});

test("the Coders page: adding coders from a list, their units deployed and in the draft, an email address, deleting a coder", async ({
  page,
  request,
}) => {
  const { study, units, ids } = await studyWithSets(request, "Coders page", ["One", "Two", "Three"], {
    coder_set: { One: "anna", Two: "bob", Three: "bob" },
  });
  const deployed = await deployDesign(request, study.id, {
    items: [loop()],
  });
  // The draft takes a unit from bob
  await api(request, "PUT", `/study/${study.id}/sets/coder_set`, {
    sets: [
      { name: ids.anna, unitIds: [units[0].id] },
      { name: ids.bob, unitIds: [units[1].id] },
    ],
  });

  await page.goto(`/research/studies/${study.id}/coders`);
  // A coder's row: their id, and their name next to it
  const row = (name: string) => page.getByRole("row").filter({ has: page.getByText(name, { exact: true }) });
  await expect(row("anna")).toContainText(ids.anna!);
  // Least far first: Coded, done / assigned; bob's draft differs from what is deployed
  await expect(page.getByRole("columnheader", { name: "Coded", exact: true })).toHaveAttribute(
    "aria-sort",
    "ascending",
  );
  await expect(row("bob")).toContainText("0 / 2");
  await row("bob")
    .getByRole("button", { name: /the draft assigns different units/ })
    .click();
  await expect(page.getByText("The draft assigns different units; deploy to apply.")).toBeVisible();
  await page.keyboard.press("Escape");
  // A unit without a coder in the draft
  await expect(page.getByText(/1 unit has no coder in the draft/)).toBeVisible();
  // Every column sorts
  await page.getByRole("button", { name: "Coder", exact: true }).click();
  await expect(page.getByRole("row").nth(1)).toContainText("anna");

  // Coders are in with their set: another way for new coders is Mixed (in Settings), and they keep theirs
  await expect(page.getByText(/Coders sign in · A set per coder ·/)).toBeVisible();
  await page.getByRole("button", { name: "Change in Settings" }).click();
  await page.locator("[data-guide=distribution]").getByRole("button", { name: "Change" }).click();
  const ways = page.getByRole("dialog", { name: "How coders get units" });
  await expect(ways.getByRole("radio", { name: /^All units/ })).toBeDisabled();
  await ways.getByRole("radio", { name: /^Mixed/ }).check();
  await ways.getByRole("button", { name: "Save" }).click();
  await expect(ways).toBeHidden();
  await api(request, "PUT", `/study/${study.id}/deployment`, { designVersionId: deployed.id });
  await page.goto(`/research/studies/${study.id}/coders`);
  // In a Mixed study, the Units column says how each coder gets them
  await expect(row("anna")).toContainText("Their set");

  // Adding coders, in a Mixed study with how they get units: one per line, with what was read before saving
  await page.getByRole("button", { name: "Add coders" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/Email addresses, one per line/).fill("email,name\ncarla@uni.nl; carla\nBOB@example.org");
  await expect(dialog.getByText("Another coder has this email address")).toBeVisible();
  // Without a name: the login's name comes at the first sign-in
  await dialog.getByLabel(/Email addresses, one per line/).fill("carla@uni.nl");
  await dialog.getByRole("radio", { name: "All units" }).check();
  await dialog.getByRole("button", { name: "Add 1 coder" }).click();
  await expect(dialog).toBeHidden();
  await expect(row("carla@uni.nl")).toBeVisible();

  // The address can change; the id stays
  // A coder's actions are in their row's menu: its ⋯ button, or a right-click on the row
  await row("anna").getByRole("button", { name: "Actions for anna" }).click();
  await page.getByRole("menuitem", { name: "Edit…" }).click();
  await dialog.getByLabel("Email address").fill("anna@uni.nl");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(row("anna")).toContainText("anna@uni.nl");
  await expect(row("anna")).toContainText(ids.anna!);

  // Deleting a coder: gone from the table, and their deployed units have no coder
  await row("bob").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete…" }).click();
  await expect(dialog.getByText(/leaves the study with their name and email address/)).toBeVisible();
  await dialog.getByRole("button", { name: "Delete for good" }).click();
  await expect(dialog).toBeHidden();
  await expect(row("bob")).toHaveCount(0);
  await expect(page.getByText(/2 units have no coder, deployed and in the draft/)).toBeVisible();
  const coderSet = (await api<Groups>(request, "GET", `/study/${study.id}/sets?live=true`)).find(
    (g) => g.name === "coder_set",
  )!;
  expect(coderSet.sets.map((s) => s.name)).toEqual([ids.anna]);
});

test("Stop this unit: a coder who answers off-topic skips the rest of that unit", async ({ page, request }) => {
  const { study } = await studyWithSets(request, "Stopping", ["First text", "Second text"], {});
  const nominal = (question: string, values: string[]) => ({
    type: "nominal",
    question,
    options: values.map((value) => ({ value })),
  });
  await deployDesign(request, study.id, {
    items: [
      {
        type: "unit_loop",
        id: "loop_1",
        children: [
          { type: "layout", template: "$unit.text" },
          { type: "question", name: "relevance", variable: nominal("Relevant?", ["useful", "off-topic"]) },
          { type: "stop", reason: "irrelevant", when: [{ question: "relevance", value: "off-topic", coders: 1 }] },
          { type: "question", name: "topic", variable: nominal("Topic?", ["politics", "other"]) },
        ],
      },
    ],
  });
  await page.goto(await studyLink(request, study));
  await question(page, "Relevant?");
  await page.getByRole("button", { name: /off-topic/ }).click();
  // On to the next unit at once: its topic isn't asked
  await expect(page.getByText("Second text").first()).toBeVisible();
  await question(page, "Relevant?");
  await page.getByRole("button", { name: /useful/ }).click();
  await question(page, "Topic?");
  await page.getByRole("button", { name: /politics/ }).click();
  await expect(page.getByText(/completed|Thank you/i).first()).toBeVisible();
  const topics = (await answers(request, study.id)).filter((a) => a.variable === "topic");
  expect(topics.map((a) => (a.value as { skip?: boolean }).skip ?? false).sort()).toEqual([false, true]);
});
