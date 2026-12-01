// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CoderResponse } from "@annotinder/contracts";
import { coderNames } from "../../../admin/coderNames";
import { ConfirmDeleteDialog } from "./CoderDeletion";
import { deletionTarget } from "./deletionTarget";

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
