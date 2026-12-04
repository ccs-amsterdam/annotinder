// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CoderProgress, CoderResponse } from "@annotinder/contracts";
import { coderNames } from "../../../admin/coderNames";
import { ConfirmDeleteDialog, DeleteByIdDialog } from "./CoderDeletion";
import { deletionTarget, sessionsTarget, type DeletionTarget } from "./deletionTarget";

afterEach(cleanup);

const names = coderNames([
  { coder: "k7m2q9xt", kind: "crowd", pseudonym: "fast blue heron", participantId: "P77" } as CoderResponse,
  { coder: "b3n8q4wz", kind: "expert", pseudonym: "old red fox", name: "Anna" } as CoderResponse,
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
  it("a crowd's coder: asks what the log keeps of participant ids, and lists them to copy", () => {
    const confirmed = dialog(["k7m2q9xt"]);
    expect(screen.getByText("P77")).toBeTruthy();
    expect(deleteButton().disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/Only their hash/));
    fireEvent.click(deleteButton());
    expect(confirmed).toEqual([{ participantIds: "hash" }]);
  });

  it("expert coders only: no such question", () => {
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
  function find(typed: string, coders: CoderProgress[] = sessions) {
    const found: DeletionTarget[] = [];
    render(<DeleteByIdDialog open coders={coders} names={names} onClose={() => {}} onFound={(t) => found.push(t)} />);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: typed } });
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    return found;
  }

  it("deletes an expert coder by id (they leave the coder set), a crowd's coder by session", () => {
    expect(find("anna\nP77").map((t) => t.select)).toEqual([{ coders: ["b3n8q4wz"], sessionIds: [1] }]);
  });

  it("finds an expert coder without sessions", () => {
    const [target] = find("Anna", []);
    expect(target).toMatchObject({ select: { coders: ["b3n8q4wz"] }, names: ["Anna"], expert: true });
  });

  it("deletes a row's expert coder, not only that session", () => {
    expect(sessionsTarget([sessions[1]!], names).select).toEqual({ coders: ["b3n8q4wz"] });
    expect(sessionsTarget([sessions[0]!], names).select).toEqual({ sessionIds: [1] });
  });
});
