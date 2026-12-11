// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SessionErrorScreen } from "./SessionNotices";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function notice(onCodeAnyway = () => {}, errorStudyId: number | null = 12) {
  render(
    <SessionErrorScreen
      error="You're a researcher in this study"
      errorCode="researcher_link"
      errorStudyId={errorStudyId}
      onRetry={() => {}}
      onStartNewSession={() => {}}
      onCodeAnyway={onCodeAnyway}
      baseUrl="/api/d/abc"
    />,
  );
}

describe("a researcher on their study's link without sign-in", () => {
  it("is told their answers count as a real coder, and can code anyway", () => {
    const onCodeAnyway = vi.fn();
    notice(onCodeAnyway);
    expect(screen.getByText("You're a researcher in this study")).toBeTruthy();
    expect(screen.getByText("Answers here count as a real coder.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Code anyway" }));
    expect(onCodeAnyway).toHaveBeenCalledOnce();
  });

  it("can preview the study instead, in the researcher pages", () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    notice();
    fireEvent.click(screen.getByRole("button", { name: "Preview instead" }));
    expect(assign).toHaveBeenCalledWith("/research/studies/12/preview");
  });
});
