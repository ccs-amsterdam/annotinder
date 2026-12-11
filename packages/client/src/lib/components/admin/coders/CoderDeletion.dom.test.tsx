// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CoderProgress, CoderResponse } from "@annotinder/contracts";
import { coderNames } from "../../../admin/coderNames";
import { ConfirmDeleteDialog, DeleteByIdDialog } from "./CoderDeletion";
import { deletionTarget, sessionsTarget, type DeletionTarget } from "./deletionTarget";

afterEach(cleanup);

const names = coderNames([
  {
    coder: "k7m2q9xt",
    joinedBy: "participant_id",
    pseudonym: "fast blue heron",
    participantId: "P77",
    sessions: 1,
  } as CoderResponse,
  { coder: "b3n8q4wz", joinedBy: "invited", pseudonym: "old red fox", name: "Anna", sessions: 2 } as CoderResponse,
  { coder: "x3x3x3x3", joinedBy: "invited", pseudonym: "calm green owl", name: "Bob", sessions: 0 } as CoderResponse,
]);

/** The dialog for deleting these coders; returns what was confirmed. */
function dialog(ids: string[]) {
  const confirmed: object[] = [];
  render(
    <ConfirmDeleteDialog
      target={deletionTarget({ coders: ids }, ids, names)}
      busy={false}
      error={null}
      onClose={() => {}}
      onConfirm={(kept) => confirmed.push(kept)}
    />,
  );
  return confirmed;
}

const deleteButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Delete for good" });

describe("deleting coders", () => {
  it("a coder who joined by the link: asks what the log keeps of participant ids, and lists them to copy", () => {
    const confirmed = dialog(["k7m2q9xt"]);
    expect(screen.getByText("P77")).toBeTruthy();
    expect(deleteButton().disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/Only their hash/));
    fireEvent.click(deleteButton());
    expect(confirmed).toEqual([{ participantIds: "hash" }]);
  });

  it("coders who sign in only: no such question", () => {
    const confirmed = dialog(["b3n8q4wz"]);
    expect(screen.queryByText(/keeps their participant ids/)).toBeNull();
    fireEvent.click(deleteButton());
    expect(confirmed).toEqual([{}]);
  });
});

describe("finding coders to delete", () => {
  const sessions = [
    { id: 1, coder: "k7m2q9xt" },
    { id: 2, coder: "b3n8q4wz" },
    { id: 3, coder: "b3n8q4wz" },
  ] as CoderProgress[];

  /** The dialog that finds coders by what is typed; returns what it found. */
  function find(typed: string) {
    const found: DeletionTarget[] = [];
    render(<DeleteByIdDialog open names={names} onClose={() => {}} onFound={(t) => found.push(t)} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: typed } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    return found;
  }

  it("says whom it found, with how many sessions", () => {
    render(<DeleteByIdDialog open names={names} onClose={() => {}} onFound={() => {}} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "anna\nP77" } });
    expect(screen.getByText("Found: P77, Anna (3 sessions)")).toBeTruthy();
  });

  it("deletes each coder found by id, with all their sessions", () => {
    const [target] = find("anna\nP77");
    expect(target).toMatchObject({ select: { coders: ["k7m2q9xt", "b3n8q4wz"] }, signedIn: true, byLink: true });
  });

  it("finds a coder who signs in, without sessions", () => {
    const [target] = find("Bob");
    expect(target).toMatchObject({ select: { coders: ["x3x3x3x3"] }, names: ["Bob"], signedIn: true });
  });

  it("deletes a row's signed-in coder, not only that session", () => {
    expect(sessionsTarget([sessions[1]!], names).select).toEqual({ coders: ["b3n8q4wz"] });
    expect(sessionsTarget([sessions[0]!], names).select).toEqual({ sessionIds: [1] });
  });
});
