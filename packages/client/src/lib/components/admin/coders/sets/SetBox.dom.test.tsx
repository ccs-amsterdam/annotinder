// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { CoderResponse, CoderSet } from "@annotinder/contracts";
import { SetBox, type SetActions } from "./SetBox";

afterEach(cleanup);

const set = (over: Partial<CoderSet> = {}): CoderSet => ({
  name: "set01",
  units: 40,
  draftUnits: 40,
  coder: "k7",
  started: false,
  done: 0,
  ...over,
});
const coder = (id: string, name: string) => ({ coder: id, name, kind: "expert", sets: [] }) as unknown as CoderResponse;

function actions(): SetActions {
  return { coders: [coder("k7", "Anna"), coder("b0", "Bob")], onAssign: vi.fn(), onSplit: vi.fn() };
}

describe("SetBox", () => {
  it("assigns a set nobody started to another coder, or to nobody", () => {
    const a = actions();
    render(<SetBox set={set()} actions={a} />);
    expect(screen.getByTestId("set-set01").getAttribute("draggable")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Actions for set set01" }));
    expect(screen.queryByRole("menuitem", { name: "Anna" })).toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: "Bob" }));
    expect(a.onAssign).toHaveBeenCalledWith(expect.objectContaining({ name: "set01" }), "b0");
  });

  it("keeps a started set with its coder: locked, and its menu splits off the uncoded units", () => {
    const a = actions();
    render(<SetBox set={set({ started: true, done: 12 })} actions={a} />);
    expect(screen.getByText("12 / 40")).toBeTruthy();
    expect(screen.getByTestId("set-set01").getAttribute("draggable")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Actions for set set01" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /New set from uncoded units/ }));
    expect(a.onSplit).toHaveBeenCalled();
    expect(a.onAssign).not.toHaveBeenCalled();
  });
});
