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

  it("is for a coder who joined by a link only: not for coders who sign in, nor in previews", () => {
    const welcomeBack = { done: 3, total: 10 };
    const byLink = { ...INITIAL_SNAPSHOT, welcomeBack };
    expect(welcomeBackShown(byLink)).toEqual(welcomeBack);
    expect(welcomeBackShown(byLink, true)).toBeNull();
    expect(welcomeBackShown({ ...byLink, signIn: "required" })).toBeNull();
    expect(welcomeBackShown(INITIAL_SNAPSHOT)).toBeNull();
  });
});
