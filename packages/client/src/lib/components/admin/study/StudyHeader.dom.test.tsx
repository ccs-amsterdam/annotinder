// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import type { DeployState } from "../../../admin/deployState";
import { study } from "../coders/codersPageFixtures";
import { DraftToast } from "./DraftToast";
import { StudyHeader } from "./StudyHeader";

afterEach(cleanup);

function header(deploy: DeployState) {
  render(
    <StudyHeader
      study={study()}
      studies={[study()]}
      tab="Coders"
      deploy={deploy}
      present={[]}
      onTabChange={() => {}}
      onBackToStudies={() => {}}
      onSwitchStudy={() => {}}
    />,
  );
  return screen.getByRole("navigation", { name: "Study" });
}

describe("the menu's Deploy button", () => {
  it("is plain Deploy with nothing pending", () => {
    const nav = header({ pending: [], blocked: null });
    expect(nav.querySelector("button[data-guide='tab-Deploy']")?.textContent).toBe("Deploy");
  });

  it("is Deploy changes with changes waiting, saying when they are blocked (the Deploy page says what)", () => {
    header({ pending: ["units 2 added"], blocked: null });
    const button = () => screen.getByRole("button", { name: "Deploy changes" });
    expect(button().getAttribute("aria-description")).toBe("Changes not deployed yet");
    cleanup();
    header({ pending: ["units 2 added"], blocked: "The design: no questions." });
    expect(button().getAttribute("aria-description")).toBe("Changes not deployed yet; something must be fixed first");
  });
});

describe("the draft toast", () => {
  it("shows once, when a change first waits, and goes", () => {
    vi.useFakeTimers();
    sessionStorage.clear();
    const { rerender } = render(<DraftToast pending={null} />);
    rerender(<DraftToast pending={[]} />);
    expect(screen.queryByRole("status")).toBeNull();
    rerender(<DraftToast pending={["units 1 added"]} />);
    expect(screen.getByRole("status").textContent).toBe("Saved as draft. Deploy to apply.");
    act(() => void vi.advanceTimersByTime(5000));
    expect(screen.queryByRole("status")).toBeNull();
    rerender(<DraftToast pending={[]} />);
    rerender(<DraftToast pending={["units 2 added"]} />);
    expect(screen.queryByRole("status")).toBeNull();
    vi.useRealTimers();
  });
});
