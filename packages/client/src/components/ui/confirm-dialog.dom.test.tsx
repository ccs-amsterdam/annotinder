// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useConfirm, type Confirm } from "@/lib/hooks/useConfirm";
import { ConfirmProvider } from "./confirm-dialog";

afterEach(cleanup);

/** `useConfirm` under a `ConfirmProvider`. */
function asker(): Confirm {
  let confirm: Confirm | null = null;
  function Asker() {
    confirm = useConfirm();
    return null;
  }
  render(
    <ConfirmProvider>
      <Asker />
    </ConfirmProvider>,
  );
  return confirm!;
}

const ask = (confirm: Confirm, options: Parameters<Confirm>[0]) => {
  let answer!: Promise<boolean>;
  act(() => {
    answer = confirm(options);
  });
  return answer;
};

describe("useConfirm", () => {
  it("asks in the app's dialog: the confirm button says yes, Cancel no", async () => {
    const confirm = asker();
    const yes = ask(confirm, { title: "Delete plan Pro?", text: "It can't be undone.", confirmLabel: "Delete" });
    const dialog = within(screen.getByRole("dialog", { name: "Delete plan Pro?" }));
    expect(dialog.getByText("It can't be undone.")).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Delete" }));
    expect(await yes).toBe(true);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    const no = ask(confirm, { title: "Pause the study?", confirmLabel: "Pause" });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await no).toBe(false);
  });

  it("a destructive action gets a destructive button; Escape cancels", async () => {
    const confirm = asker();
    const answer = ask(confirm, { title: "Revoke this key?", confirmLabel: "Revoke", destructive: true });
    expect(screen.getByRole("button", { name: "Revoke" }).className).toContain("bg-destructive");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(await answer).toBe(false);
  });

  it("a message has one button; a new question cancels the open one", async () => {
    const confirm = asker();
    const first = ask(confirm, { title: "Could not delete the draft", confirmLabel: "OK", cancelLabel: null });
    expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull();
    const second = ask(confirm, { title: "Delete unit u2?", confirmLabel: "Delete" });
    expect(await first).toBe(false);
    fireEvent.click(
      within(screen.getByRole("dialog", { name: "Delete unit u2?" })).getByRole("button", { name: "Delete" }),
    );
    expect(await second).toBe(true);
  });

  it("without a provider, asking fails (nothing is done unasked)", async () => {
    const { result } = renderHook(() => useConfirm());
    await expect(result.current({ title: "Delete?", confirmLabel: "Delete" })).rejects.toThrow(/ConfirmProvider/);
  });
});
