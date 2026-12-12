// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import {
  DEFAULT_BLOCK_MESSAGE,
  type CoderResponse,
  type CodersUpdate,
  type DeleteCoders,
  type DistributionMode,
} from "@annotinder/contracts";
import { CodersPage } from "./CodersPage";
import { clientWith, coder, study, STUDY_KEY, withCache } from "./codersPageFixtures";

// The Coders page, simple first: who is in in one line, the Units column
// only when coders differ, and each coder's actions in their row's menu or,
// for the selected coders, in the bar above the table (`POST
// /coders/update`, `POST /coders/delete`, at once).

afterEach(cleanup);

const anna = coder("a1", { name: "Anna", distribution: "own" });
const bob = coder("b2", { name: "Bob", distribution: "own" });
const visitor = coder("d4", { name: null, email: null, joinedBy: "public", pseudonym: "calm green owl" });

/** The Coders page with these coders and this distribution for new coders; its calls. */
function page(coders: CoderResponse[], mode: DistributionMode = "own") {
  const updateCoders = vi.fn<(body: CodersUpdate) => Promise<{ coders: CoderResponse[] }>>(async () => ({ coders }));
  const deleteCoders = vi.fn<(body: DeleteCoders) => Promise<object>>(async () => ({}));
  withCache(<CodersPage client={clientWith({ updateCoders, deleteCoders })} onOpenUnits={() => {}} />, [
    [STUDY_KEY, study({ join: { signIn: true } })],
    [[...STUDY_KEY, "coders"], { coders, unassigned: { live: null, draft: 0 } }],
    [[...STUDY_KEY, "coders", "distribution"], { draft: { mode }, deployed: null }],
    [[...STUDY_KEY, "coders", "changes"], { join: null, distribution: null }],
    [[...STUDY_KEY, "units"], [{ id: "u1" }]],
  ]);
  return { updateCoders, deleteCoders };
}
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
/** Opens a coder's menu by its ⋯ button and picks an item. */
const fromMenu = (who: string, item: string) => {
  fireEvent.keyDown(button(`Actions for ${who}`), { key: "Enter" });
  fireEvent.click(within(screen.getByRole("menu")).getByRole("menuitem", { name: item }));
};
const select = (who: string) => fireEvent.click(screen.getByRole("checkbox", { name: `Select ${who}` }));
const bar = () => within(screen.getByRole("toolbar", { name: "Selected items" }));
const headers = () => screen.getAllByRole("columnheader").map((th) => th.textContent);

describe("the Coders page, simple first", () => {
  it("without coders: the two settings, and nothing about coders who are in", () => {
    page([]);
    expect(screen.queryByText(/are in;|is in;/)).toBeNull();
    expect(screen.getByText("How coders join:")).toBeTruthy();
    fireEvent.click(within(document.querySelector("[data-guide=who-codes]") as HTMLElement).getByText("Change"));
    expect(screen.getByText("How coders take part in the study.")).toBeTruthy();
  });

  it("with coders: how many are in, and how many can still continue", () => {
    page([anna, bob, coder("c3", { name: "Carla", distribution: "own", access: "finished" })]);
    expect(screen.getByText("3 coders are in; 2 can still continue.")).toBeTruthy();
    fireEvent.click(within(document.querySelector("[data-guide=who-codes]") as HTMLElement).getByText("Change"));
    expect(screen.getByText(/For coders who join from now on/)).toBeTruthy();
  });

  it("shows the Units column only when coders differ in how they get units", () => {
    page([anna, bob], "own");
    expect(headers()).not.toContain("Units");
    cleanup();
    page([anna, bob], "all");
    expect(headers()).toContain("Units");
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
    const blocked = coder("b2", { name: "Bob", distribution: "own", blockedAt: new Date(), access: "blocked" });
    const { updateCoders } = page([anna, blocked]);
    select("Anna");
    expect(bar().queryByRole("button", { name: "Unblock" })).toBeNull();
    select("Bob");
    fireEvent.click(bar().getByRole("button", { name: "Unblock" }));
    await waitFor(() => expect(updateCoders).toHaveBeenCalledWith({ coders: ["b2"], blocked: false }));
  });
});

describe("changing how coders get units", () => {
  const way = (name: string) => within(screen.getByRole("dialog")).getByRole<HTMLInputElement>("radio", { name });

  it("starts on their way, and saves another one", async () => {
    const { updateCoders } = page([anna]);
    fromMenu("Anna", "Change how they get units…");
    expect(screen.getByRole("dialog", { name: "How Anna gets units" })).toBeTruthy();
    expect(way("Their set").checked).toBe(true);
    expect(button("Save").disabled).toBe(true);
    fireEvent.click(way("Units that still need coders"));
    fireEvent.click(button("Save"));
    await waitFor(() => expect(updateCoders).toHaveBeenCalledWith({ coders: ["a1"], distribution: "divided" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("a coder who joined by the link can't have a set, nor give units", () => {
    page([visitor]);
    fireEvent.keyDown(button("Actions for calm green owl"), { key: "Enter" });
    expect(screen.queryByRole("menuitem", { name: /Give units/ })).toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: "Change how they get units…" }));
    expect(way("All units").checked).toBe(true);
    expect(screen.getByRole<HTMLInputElement>("radio", { name: /Their set/ }).disabled).toBe(true);
    expect(screen.getByText("Only for coders who sign in.")).toBeTruthy();
  });

  it("for selected coders with different ways, nothing is chosen at first", async () => {
    const { updateCoders } = page([anna, visitor]);
    select("Anna");
    select("calm green owl");
    fireEvent.click(bar().getByRole("button", { name: "Change how they get units…" }));
    expect(screen.getByRole("dialog", { name: "How 2 coders get units" })).toBeTruthy();
    expect(way("All units").checked).toBe(false);
    fireEvent.click(way("All units"));
    fireEvent.click(button("Save"));
    await waitFor(() => expect(updateCoders).toHaveBeenCalledWith({ coders: ["a1", "d4"], distribution: "all" }));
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
});
