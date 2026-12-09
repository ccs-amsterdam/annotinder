// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { INITIAL_SNAPSHOT } from "../../studyManager/snapshots";
import { welcomeBackShown } from "../../studyManager/welcomeBack";
import { WelcomeBackLine } from "./WelcomeBackLine";

afterEach(cleanup);

describe("the welcome back line", () => {
  it("says where the coder left off, of how many, and can be dismissed", () => {
    const onDismiss = vi.fn();
    render(<WelcomeBackLine welcome={{ done: 12, total: 40 }} onDismiss={onDismiss} />);
    expect(screen.getByRole("status").textContent).toContain(
      "Welcome back: you continue where you left off (12 of 40 done)",
    );
    fireEvent.click(screen.getByLabelText("Dismiss"));
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("says only how many are done when the total isn't known (a shared queue)", () => {
    render(<WelcomeBackLine welcome={{ done: 12, total: null }} onDismiss={() => {}} />);
    expect(screen.getByRole("status").textContent).toContain("(12 done)");
  });

  it("is for a crowd's coder only: not for expert coders, nor in previews", () => {
    const welcomeBack = { done: 3, total: 10 };
    const crowd = { ...INITIAL_SNAPSHOT, welcomeBack };
    expect(welcomeBackShown(crowd)).toEqual(welcomeBack);
    expect(welcomeBackShown(crowd, true)).toBeNull();
    expect(welcomeBackShown({ ...crowd, signIn: "required" })).toBeNull();
    expect(welcomeBackShown(INITIAL_SNAPSHOT)).toBeNull();
  });
});
