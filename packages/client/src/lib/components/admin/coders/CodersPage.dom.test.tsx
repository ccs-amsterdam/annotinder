// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import {
  DEFAULT_BLOCK_MESSAGE,
  type CoderResponse,
  type CodersUpdate,
  type DeleteCoders,
  type Distribution,
  type DistributionWrite,
  type SetGroupResponse,
  type StudyKind,
  type StudyResponse,
  type StudyWrite,
} from "@annotinder/contracts";
import { CodersPage } from "./CodersPage";
import { clientWith, coder, study, STUDY_KEY, withCache } from "./codersPageFixtures";

// The Coders page, simple first: who is in, how coders get units (the two
// ways of a team or a crowd), who the coders are in a line, and each
// coder's actions in their row's menu or, for the selected coders, in the
// bar above the table (`POST /coders/update`, `POST /coders/delete`, at once).

afterEach(cleanup);

const anna = coder("a1", { name: "Anna" });
const bob = coder("b2", { name: "Bob" });
const visitor = coder("d4", { name: null, email: null, joinedBy: "public", pseudoId: "calm green owl" });

/** The Coders page of a team (or a crowd) with these coders, how they get units (deployed) and group sets; its calls. */
function page(
  coders: CoderResponse[],
  kind: StudyKind = "team",
  distribution: Distribution = { mode: "own" },
  groupSets: SetGroupResponse[] = [],
) {
  const updateCoders = vi.fn<(body: CodersUpdate) => Promise<{ coders: CoderResponse[] }>>(async () => ({ coders }));
  const deleteCoders = vi.fn<(body: DeleteCoders) => Promise<object>>(async () => ({}));
  const putDistribution = vi.fn<(body: DistributionWrite) => Promise<void>>(async () => {});
  const onOpenSettings = vi.fn();
  const createCoders = vi.fn(async () => ({ coders: [] }));
  const updateStudy = vi.fn<(id: number, body: StudyWrite) => Promise<StudyResponse>>(async () => study({ kind }));
  const client = clientWith({ updateCoders, deleteCoders, createCoders, putDistribution, updateStudy });
  withCache(<CodersPage client={client} onOpenUnits={() => {}} onOpenSettings={onOpenSettings} />, [
    [STUDY_KEY, study({ kind })],
    [[...STUDY_KEY, "coders"], { coders, unassigned: { live: null, draft: 0 } }],
    [[...STUDY_KEY, "coders", "distribution"], { draft: distribution, deployed: distribution }],
    [[...STUDY_KEY, "units"], [{ id: "u1" }]],
    [[...STUDY_KEY, "sets", "draft"], groupSets],
  ]);
  return { updateCoders, deleteCoders, createCoders, putDistribution, updateStudy, onOpenSettings };
}
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
/** Opens a coder's menu by its ⋯ button and picks an item. */
const fromMenu = (who: string, item: string) => {
  fireEvent.keyDown(button(`Actions for ${who}`), { key: "Enter" });
  fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: item }));
};
const select = (who: string) => fireEvent.click(screen.getByRole("checkbox", { name: `Select ${who}` }));
const bar = () => within(screen.getByRole("toolbar", { name: "Selected items" }));
const way = (name: string, group: string) =>
  within(screen.getByRole("radiogroup", { name: group })).getByRole<HTMLInputElement>("radio", { name });
const GROUPS = "Assign coders to unit groups?";
const DIVIDED = "How are units divided?";
const TAKE_PART = "How do coders take part?";
const teamWay = (name: string) => way(name, "How are units assigned to coders?");

describe("the Coders page, simple first", () => {
  it("without coders: who the coders are in a line, with the way to Settings, and nothing about coders who are in", () => {
    const { onOpenSettings } = page([]);
    expect(screen.queryByText(/are in;|is in;/)).toBeNull();
    expect(screen.getByText(/Coders: a team: coders sign in ·/)).toBeTruthy();
    fireEvent.click(button("Most coders and contact address in Settings"));
    expect(onOpenSettings).toHaveBeenCalled();
  });

  it("with coders: how many are in, and how many can still continue", () => {
    page([anna, bob, coder("c3", { name: "Carla", access: "finished" })]);
    expect(screen.getByText("3 coders are in; 2 can still continue.")).toBeTruthy();
  });
});

describe("how coders get units", () => {
  it("a team: I assign them, or automatically divided; saved after a warning, with the numbers to start with", async () => {
    const { putDistribution } = page([anna]);
    expect(teamWay("I assign them").checked).toBe(true);
    expect(screen.queryByRole("radio", { name: "Everyone codes all units" })).toBeNull();
    fireEvent.click(teamWay("Automatically divide units"));
    const warning = within(await screen.findByRole("dialog", { name: "Divide units automatically?" }));
    expect(warning.getByText(/Switching back means assigning them again/)).toBeTruthy();
    fireEvent.click(warning.getByRole("button", { name: "Divide automatically" }));
    await waitFor(() =>
      expect(putDistribution).toHaveBeenCalledWith({
        distribution: { mode: "divided", divide: { codersPerUnit: { min: 1 } } },
      }),
    );
  });

  it("a crowd: everyone all units, or automatically divided, chosen at once; no Add coders", async () => {
    const { putDistribution } = page([visitor], "crowd", { mode: "divided", divide: { codersPerUnit: { min: 3 } } });
    expect(way("Automatically divide units", DIVIDED).checked).toBe(true);
    expect(screen.queryByRole("button", { name: "Add coders" })).toBeNull();
    // The way chosen shows as chosen while it is saved
    putDistribution.mockImplementation(() => new Promise(() => {}));
    fireEvent.click(way("Everyone codes all units", DIVIDED));
    await waitFor(() => expect(putDistribution).toHaveBeenCalledWith({ distribution: { mode: "all" } }));
    await waitFor(() => expect(way("Everyone codes all units", DIVIDED).checked).toBe(true));
  });

  it("a crowd without coders says they come by the link", () => {
    page([], "crowd", { mode: "all" });
    expect(screen.getByText(/Coders appear here when they open the study's link/)).toBeTruthy();
  });
});

describe("a crowd's questions", () => {
  const groupSet = (name: string, groups: string[]): SetGroupResponse => ({
    name,
    sets: groups.map((g, i) => ({ name: g, unitIds: [i + 1], ordered: false })),
  });

  it("without groups: no unit groups until Yes, which offers to assign them", () => {
    page([visitor], "crowd", { mode: "all" });
    expect(way("No", GROUPS).checked).toBe(true);
    expect(screen.queryByRole("button", { name: "Assign groups…" })).toBeNull();
    fireEvent.click(way("Yes", GROUPS));
    expect(button("Assign groups…")).toBeTruthy();
    expect(way("Everyone codes all units", DIVIDED)).toBeTruthy();
  });

  it("with groups: Yes (No only once they are gone), divided in their group, and a group filters the coders", () => {
    const inA = coder("e5", { name: "Eva", groups: { tone: "a" } });
    const inB = coder("f6", { name: "Finn", groups: { tone: "b" } });
    page([inA, inB], "crowd", { mode: "all" }, [groupSet("tone", ["a", "b"])]);
    expect(way("Yes", GROUPS).checked).toBe(true);
    expect(way("No", GROUPS).disabled).toBe(true);
    expect(way("Everyone codes all units in their group", DIVIDED).checked).toBe(true);
    fireEvent.click(screen.getByTitle("a: 1 unit, 1 coder"));
    expect(screen.getByText(/The coders in group/).textContent).toBe(
      "The coders in group a of tone (1) · Show all coders",
    );
    expect(screen.getByText("Eva")).toBeTruthy();
    expect(screen.queryByText("Finn")).toBeNull();
    fireEvent.click(button("Show all coders"));
    expect(screen.getByText("Finn")).toBeTruthy();
  });

  it("individual links carry a participant id, in a URL parameter; or a single link", async () => {
    const { updateStudy } = page([], "crowd", { mode: "all" });
    expect(way("A single link", TAKE_PART).checked).toBe(true);
    fireEvent.click(way("Individual links with a participant id", TAKE_PART));
    fireEvent.change(screen.getByLabelText("URL parameter"), { target: { value: "PROLIFIC_PID" } });
    fireEvent.click(button("Save"));
    await waitFor(() =>
      expect(updateStudy).toHaveBeenCalledWith(1, { name: "News", participantParam: { param: "PROLIFIC_PID" } }),
    );
  });

  it("a participant id can be marked personal data", async () => {
    const { updateStudy } = page([], "crowd", { mode: "all" });
    fireEvent.click(way("Individual links with a participant id", TAKE_PART));
    fireEvent.click(screen.getByRole("checkbox", { name: "The participant id is personal data" }));
    fireEvent.click(button("Save"));
    await waitFor(() =>
      expect(updateStudy).toHaveBeenCalledWith(1, {
        name: "News",
        participantParam: { param: "participant_id", personalData: true },
      }),
    );
  });
});

describe("adding coders", () => {
  it("a team adds coders by email address", async () => {
    const { createCoders } = page([anna]);
    fireEvent.click(button("Add coders"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "carla@uni.nl" } });
    fireEvent.click(button("Add 1 coder"));
    await waitFor(() => expect(createCoders).toHaveBeenCalledWith({ coders: [{ email: "carla@uni.nl" }] }));
  });
});

describe("blocking coders", () => {
  it("blocks a coder from their menu with the message they will see, and unblocks a blocked one", async () => {
    const { updateCoders } = page([anna, coder("b2", { name: "Bob", blockedAt: new Date(), access: "blocked" })]);
    fromMenu("Anna", "Block…");
    const dialog = within(screen.getByRole("dialog", { name: "Block Anna?" }));
    const message = dialog.getByRole<HTMLTextAreaElement>("textbox", { name: "What blocked coders see" });
    expect(message.value).toBe(DEFAULT_BLOCK_MESSAGE);
    fireEvent.change(message, { target: { value: "We have enough answers. Thank you!" } });
    fireEvent.click(dialog.getByRole("button", { name: "Block" }));
    await waitFor(() =>
      expect(updateCoders).toHaveBeenCalledWith({
        coders: ["a1"],
        blocked: true,
        blockMessage: "We have enough answers. Thank you!",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fromMenu("Bob", "Unblock");
    await waitFor(() => expect(updateCoders).toHaveBeenCalledWith({ coders: ["b2"], blocked: false }));
  });

  it("blocks the selected coders at once, from the bar above the table", async () => {
    const { updateCoders } = page([anna, bob, visitor]);
    select("Anna");
    select("calm green owl");
    expect(bar().getByText("2 selected")).toBeTruthy();
    fireEvent.click(bar().getByRole("button", { name: "Block…" }));
    const dialog = within(screen.getByRole("dialog", { name: "Block 2 coders?" }));
    fireEvent.click(dialog.getByRole("button", { name: "Block" }));
    await waitFor(() => expect(updateCoders).toHaveBeenCalledWith({ coders: ["a1", "d4"], blocked: true }));
  });

  it("the bar offers Unblock only when a blocked coder is selected, and unblocks only those", async () => {
    const blocked = coder("b2", { name: "Bob", blockedAt: new Date(), access: "blocked" });
    const { updateCoders } = page([anna, blocked]);
    select("Anna");
    expect(bar().queryByRole("button", { name: "Unblock" })).toBeNull();
    select("Bob");
    fireEvent.click(bar().getByRole("button", { name: "Unblock" }));
    await waitFor(() => expect(updateCoders).toHaveBeenCalledWith({ coders: ["b2"], blocked: false }));
  });
});

describe("deleting coders", () => {
  it("deletes the selected coders after confirming", async () => {
    const { deleteCoders } = page([anna, bob]);
    fireEvent.click(screen.getByRole("checkbox", { name: "Select all coders" }));
    fireEvent.click(bar().getByRole("button", { name: "Delete…" }));
    const dialog = within(screen.getByRole("dialog", { name: "Delete these coders' data?" }));
    fireEvent.click(dialog.getByRole("button", { name: "Delete for good" }));
    await waitFor(() => expect(deleteCoders).toHaveBeenCalledWith({ coders: ["a1", "b2"] }));
  });

  it("has no tabs; a coder's last session, or Coding now, and their sessions from their menu", async () => {
    const seen = new Date("2026-11-03T09:00:00Z");
    page([
      coder("a1", { name: "Anna", sessions: 1, lastSession: seen }),
      coder("b2", { name: "Bob", codingNow: true }),
    ]);
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getByRole("columnheader", { name: "Last session" })).toBeTruthy();
    expect(within(screen.getByText("Bob").closest("tr")!).getByText("Coding now")).toBeTruthy();
    fireEvent.keyDown(button("Actions for Bob"), { key: "Enter" });
    expect(
      within(screen.getByRole("menu")).getByRole("menuitem", { name: "Sessions…" }).hasAttribute("data-disabled"),
    ).toBe(true);
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    fromMenu("Anna", "Sessions…");
    expect(await screen.findByRole("dialog", { name: "Sessions of Anna" })).toBeTruthy();
  });
});
