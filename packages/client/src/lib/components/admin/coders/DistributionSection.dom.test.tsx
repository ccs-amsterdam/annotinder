// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import type { CoderChanges, Distribution, DistributionWrite, Join } from "@annotinder/contracts";
import { asksAbout, change, clientWith, coder, study, STUDY_KEY, withCache } from "./codersPageFixtures";
import { DistributionSection } from "./DistributionSection";

afterEach(cleanup);

interface Start {
  deployed?: Distribution | null;
  join?: Join | null;
  units?: number;
  changes?: CoderChanges;
  /** What the server answers a save without an answer about coders who are in. */
  refuse?: Error | null;
}

/** The section with this draft, and a client that saves the distribution. */
function section(draft: Distribution, start: Start = {}) {
  const { deployed = null, join = { signIn: true }, units = 3, refuse = null } = start;
  const putDistribution = vi.fn(async (body: DistributionWrite) => {
    if (refuse && body.existingCoders === undefined) throw refuse;
    return { draft: body.distribution, deployed };
  });
  withCache(<DistributionSection client={clientWith({ putDistribution })} />, [
    [STUDY_KEY, study({ join })],
    [[...STUDY_KEY, "coders", "distribution"], { draft, deployed }],
    [[...STUDY_KEY, "coders", "changes"], start.changes ?? { join: null, distribution: null }],
    [[...STUDY_KEY, "coders"], { coders: [coder("a1", { distribution: "own" })] }],
    [[...STUDY_KEY, "units"], Array.from({ length: units }, (_, i) => ({ id: `u${i}` }))],
    [[...STUDY_KEY, "deployment"], deployed ? { designVersionId: 1 } : null],
    [[...STUDY_KEY, "designVersions"], []],
  ]);
  return putDistribution;
}

const open = () => fireEvent.click(screen.getByRole("button", { name: "Change" }));
const mode = (name: RegExp) => screen.getByRole<HTMLInputElement>("radio", { name });
const save = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save" });

describe("the unit distribution on the Coders page", () => {
  it("is one line; Change opens the modes, and Save saves the chosen one", async () => {
    const put = section({ mode: "divided", divide: { priority: "random", codersPerUnit: { min: 2, max: 6 } } });
    expect(screen.getByText("Units that still need coders: each unit to 2–6 coders, random")).toBeTruthy();
    open();
    fireEvent.click(mode(/A set per coder/));
    fireEvent.click(save());
    await waitFor(() => expect(put).toHaveBeenCalledWith({ distribution: { mode: "own" } }));
  });

  it("units that still need coders can't be saved until their order is chosen, and a batch's size set", () => {
    const put = section({ mode: "all" });
    open();
    fireEvent.click(mode(/Units that still need coders/));
    expect(save().disabled).toBe(true);
    expect(screen.getByText(/Choose the order units are handed out in/)).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /Random, in batches/ }));
    expect(save().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Units in a batch"), { target: { value: "30" } });
    expect(save().disabled).toBe(false);
    fireEvent.click(save());
    return waitFor(() =>
      expect(put).toHaveBeenCalledWith({
        distribution: { mode: "divided", divide: { codersPerUnit: { min: 1 }, priority: "batch", batchSize: 30 } },
      }),
    );
  });

  it("after deploying, a new mode says it is for coders who join after the next deploy", () => {
    section({ mode: "all" }, { deployed: { mode: "all" } });
    open();
    expect(screen.queryByText(/coders who join get units the new way/)).toBeNull();
    fireEvent.click(mode(/A set per coder/));
    expect(
      screen.getByText(/After the next deploy, coders who join get units the new way; answers given stay/),
    ).toBeTruthy();
  });

  it("units by condition: clicking the box explains, and doesn't tick it", () => {
    section({ mode: "all" });
    open();
    const box = screen.getByLabelText<HTMLInputElement>(/Coders see units based on their assigned condition/);
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    expect(box.checked).toBe(false);
    expect(screen.getByText("Units by condition")).toBeTruthy();
  });

  it("a set per coder is only for coders who sign in and can't sign up: otherwise it says why not", () => {
    section({ mode: "all" }, { join: { signIn: false } });
    open();
    expect(mode(/A set per coder/).disabled).toBe(true);
    expect(screen.getByText(/A set per coder needs coders who sign in/)).toBeTruthy();
    cleanup();
    section({ mode: "all" }, { join: { signIn: true, signup: { open: true, emailDomain: null, maxCoders: null } } });
    open();
    expect(mode(/A set per coder/).disabled).toBe(true);
    expect(screen.getByText(/turn off signing up/)).toBeTruthy();
    cleanup();
    section({ mode: "all" });
    open();
    expect(mode(/A set per coder/).disabled).toBe(false);
  });

  it("a study without units says so instead", () => {
    section({ mode: "all" }, { units: 0 });
    expect(screen.getByText("This study has no units: every coder answers the questions.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Change" })).toBeNull();
  });
});

describe("changing the distribution while coders are in", () => {
  const asked = change({ choices: ["keep", "move", "block"] });

  /** Saves "All units" where a coder has their set; the server asks about them. */
  function toAll() {
    const put = section({ mode: "own" }, { deployed: { mode: "own" }, refuse: asksAbout(asked) });
    open();
    fireEvent.click(mode(/All units/));
    fireEvent.click(save());
    return put;
  }
  const question = () => screen.findByRole("dialog", { name: "Coders who get units another way" });

  it("asks what happens to them: Keep (the default), Move or Block", async () => {
    toAll();
    const dialog = within(await question());
    expect(
      dialog.getByText(
        "6 coders can still continue (2 of them finished, but can reopen). They get the units of their set. Move them to all units too?",
      ),
    ).toBeTruthy();
    expect(dialog.getByText("14 coders finished: nothing changes for them.")).toBeTruthy();
    for (const name of ["Keep", "Move", "Block", "Cancel"]) expect(dialog.getByRole("button", { name })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(dialog.getByRole("button", { name: "Keep" })));
  });

  it("saves again with the choice", async () => {
    const put = toAll();
    fireEvent.click(within(await question()).getByRole("button", { name: "Move" }));
    await waitFor(() => expect(put).toHaveBeenCalledWith({ distribution: { mode: "all" }, existingCoders: "move" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("Cancel saves nothing", async () => {
    const put = toAll();
    fireEvent.click(within(await question()).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Coders who get units another way" })).toBeNull());
    expect(put).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledWith({ distribution: { mode: "all" } });
  });

  it("shows the stored answer under the setting", () => {
    section({ mode: "all" }, { changes: { join: null, distribution: change({ choice: "keep" }) } });
    expect(screen.getByText("At the next deploy: 6 coders keep the units of their set.")).toBeTruthy();
  });
});
