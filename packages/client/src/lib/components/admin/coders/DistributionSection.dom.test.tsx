// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import type { Distribution, DistributionMode, DistributionWrite, Join } from "@annotinder/contracts";
import { ResearcherApiError } from "../../../api/httpResearcherApi";
import { clientWith, study, STUDY_KEY, withCache } from "./codersPageFixtures";
import { DistributionSection } from "./DistributionSection";

afterEach(cleanup);

interface Start {
  deployed?: Distribution | null;
  join?: Join | null;
  units?: number;
  /** The ways the coders who are in have. */
  inUse?: DistributionMode[];
  /** What the server answers a save. */
  refuse?: Error | null;
}

/** The section with this draft, and a client that saves the distribution. */
function section(draft: Distribution, start: Start = {}) {
  const { deployed = null, join = { signIn: true }, units = 3, inUse = [], refuse = null } = start;
  const putDistribution = vi.fn(async (body: DistributionWrite) => {
    if (refuse) throw refuse;
    return { draft: body.distribution, deployed, inUse };
  });
  withCache(<DistributionSection client={clientWith({ putDistribution })} />, [
    [STUDY_KEY, study({ join })],
    [[...STUDY_KEY, "coders", "distribution"], { draft, deployed, inUse }],
    [[...STUDY_KEY, "units"], Array.from({ length: units }, (_, i) => ({ id: `u${i}` }))],
    [[...STUDY_KEY, "deployment"], deployed ? { designVersionId: 1 } : null],
    [[...STUDY_KEY, "designVersions"], []],
  ]);
  return putDistribution;
}

const open = () => fireEvent.click(screen.getByRole("button", { name: "Change" }));
const mode = (name: RegExp) => screen.getByRole<HTMLInputElement>("radio", { name });
const save = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save" });

describe("how coders get units, in Settings", () => {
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

  it("before coders are in, any way can be chosen, and Mixed isn't offered", () => {
    section({ mode: "all" });
    open();
    for (const name of [/All units/, /Units that still need coders/, /A set per coder/])
      expect(mode(name).disabled).toBe(false);
    expect(screen.queryByRole("radio", { name: /Mixed/ })).toBeNull();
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

describe("once coders are in", () => {
  it("offers one way only if every coder who can still continue has it, and Mixed", async () => {
    const put = section({ mode: "own" }, { deployed: { mode: "own" }, inUse: ["own"] });
    open();
    expect(screen.getByText(/One way for every coder is offered only if/)).toBeTruthy();
    expect(mode(/All units/).disabled).toBe(true);
    expect(mode(/Units that still need coders/).disabled).toBe(true);
    expect(screen.getAllByText("Coders who are in get units another way.")).toHaveLength(2);
    fireEvent.click(mode(/Mixed/));
    fireEvent.click(save());
    await waitFor(() => expect(put).toHaveBeenCalledWith({ distribution: { mode: "mixed" } }));
  });

  it("in Mixed, offers back to one way once every coder who can still continue has it", () => {
    section({ mode: "mixed" }, { deployed: { mode: "mixed" }, inUse: ["all"] });
    open();
    expect(mode(/All units/).disabled).toBe(false);
    expect(mode(/A set per coder/).disabled).toBe(true);
    expect(mode(/Mixed/).checked).toBe(true);
  });

  it("in Mixed, the numbers of units that still need coders are optional, one set for the study", async () => {
    const put = section({ mode: "mixed" }, { deployed: { mode: "mixed" }, inUse: ["all", "own"] });
    open();
    fireEvent.click(screen.getByLabelText(/New coders can get units that still need coders/));
    fireEvent.click(screen.getByRole("radio", { name: /^Random :/ }));
    fireEvent.click(save());
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith({
        distribution: { mode: "mixed", divide: { codersPerUnit: { min: 1 }, priority: "random" } },
      }),
    );
  });

  it("shows what the server says when it refuses", async () => {
    section(
      { mode: "all" },
      { deployed: { mode: "all" }, refuse: new ResearcherApiError(409, "Coders who are in get units another way") },
    );
    open();
    fireEvent.click(mode(/A set per coder/));
    fireEvent.click(save());
    expect(await screen.findByText("Coders who are in get units another way")).toBeTruthy();
  });
});
