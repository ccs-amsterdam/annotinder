// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { TimeToFinish } from "@annotinder/contracts";
import { TimeLimitsCard } from "./TimeLimitsCard";

afterEach(cleanup);

/** The card, with this time to finish; what it was changed to. */
function card(finish: TimeToFinish = { finishMinutes: null, finishBy: null }) {
  const onFinishChange = vi.fn();
  render(
    <TimeLimitsCard finish={finish} onFinishChange={onFinishChange} reopenMinutes={180} onReopenChange={vi.fn()} />,
  );
  return onFinishChange;
}

describe("the Time limits card", () => {
  it("holds the time to finish and the reopen time", () => {
    card();
    expect(screen.getByText("Time limits")).toBeTruthy();
    expect(screen.getByText("Time to finish")).toBeTruthy();
    expect(screen.getByText("When coders finish")).toBeTruthy();
  });

  it("has no limit until one is turned on: a time after starting, in days", () => {
    const changed = card();
    const time = screen.getByLabelText("Time to finish after starting") as HTMLInputElement;
    expect(time.disabled).toBe(true);
    fireEvent.click(screen.getAllByRole("checkbox")[0]!);
    expect(changed).toHaveBeenLastCalledWith({ finishMinutes: 3 * 24 * 60, finishBy: null });
  });

  it("changes the time after starting, and the date", () => {
    const finishBy = new Date(2027, 0, 15, 17, 0);
    const changed = card({ finishMinutes: 2 * 60, finishBy });
    fireEvent.change(screen.getByLabelText("Time to finish after starting"), { target: { value: "5" } });
    expect(changed).toHaveBeenLastCalledWith({ finishMinutes: 5 * 60, finishBy });
    const date = screen.getByLabelText("Date to finish before") as HTMLInputElement;
    expect(date.value).toBe("2027-01-15T17:00");
    fireEvent.change(date, { target: { value: "2027-01-20T09:30" } });
    expect(changed).toHaveBeenLastCalledWith({ finishMinutes: 2 * 60, finishBy: new Date(2027, 0, 20, 9, 30) });
  });
});
