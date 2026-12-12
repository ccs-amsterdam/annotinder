// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { DEFAULT_BLOCK_MESSAGE, type CoderResponse, type CodersUpdate } from "@annotinder/contracts";
import { CodersPage } from "./CodersPage";
import { clientWith, coder, study, STUDY_KEY, withCache } from "./codersPageFixtures";

// A coder's own way of getting units, and blocking them: row actions of the
// coders table, saved at once (`POST /coders/update`).

afterEach(cleanup);

const anna = coder("a1", { name: "Anna", distribution: "own" });
const visitor = coder("d4", { name: null, email: null, joinedBy: "public", pseudonym: "calm green owl" });

/** The Coders page with these coders; its updateCoders. */
function page(coders: CoderResponse[]) {
  const updateCoders = vi.fn<(body: CodersUpdate) => Promise<{ coders: CoderResponse[] }>>(async () => ({ coders }));
  withCache(<CodersPage client={clientWith({ updateCoders })} onOpenUnits={() => {}} />, [
    [STUDY_KEY, study({ join: { signIn: true } })],
    [[...STUDY_KEY, "coders"], { coders }],
    [[...STUDY_KEY, "coders", "distribution"], { draft: { mode: "all" }, deployed: null }],
    [[...STUDY_KEY, "coders", "changes"], { join: null, distribution: null }],
    [[...STUDY_KEY, "units"], [{ id: "u1" }]],
  ]);
  return updateCoders;
}
const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

describe("blocking a coder", () => {
  it("blocks a coder with the message they will see (the default text, edited), and unblocks a blocked one", async () => {
    const updateCoders = page([anna, coder("b2", { name: "Bob", blockedAt: new Date(), access: "blocked" })]);
    fireEvent.click(button("Block Anna"));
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
    fireEvent.click(button("Unblock Bob"));
    await waitFor(() => expect(updateCoders).toHaveBeenCalledWith({ coders: ["b2"], blocked: false }));
  });
});

describe("changing how a coder gets units", () => {
  const way = (name: string) => within(screen.getByRole("dialog")).getByRole<HTMLInputElement>("radio", { name });

  it("starts on their way, and saves another one", async () => {
    const updateCoders = page([anna]);
    fireEvent.click(button("Change how Anna gets units"));
    expect(screen.getByRole("dialog", { name: "How Anna gets units" })).toBeTruthy();
    expect(way("Their set").checked).toBe(true);
    expect(button("Save").disabled).toBe(true);
    fireEvent.click(way("Units that still need coders"));
    fireEvent.click(button("Save"));
    await waitFor(() => expect(updateCoders).toHaveBeenCalledWith({ coders: ["a1"], distribution: "divided" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("a coder who joined by the link can't have a set", () => {
    page([visitor]);
    fireEvent.click(button("Change how calm green owl gets units"));
    expect(way("All units").checked).toBe(true);
    expect(screen.getByRole<HTMLInputElement>("radio", { name: /Their set/ }).disabled).toBe(true);
    expect(screen.getByText("Only for coders who sign in.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Give units of/ })).toBeNull();
  });
});
