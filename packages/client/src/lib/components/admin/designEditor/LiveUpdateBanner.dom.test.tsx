// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { Present } from "@annotinder/contracts";
import { listNames } from "../../../admin/liveText";
import { LiveUpdateBanner } from "./LiveUpdateBanner";

// The design editor's banner: a newer version saved meanwhile, and who else is on the Questions page.

afterEach(cleanup);

const at = new Date(2026, 0, 5, 10, 42);
const anna: Present = { user: 2, name: "Anna Smith", page: "Design", since: at };

describe("LiveUpdateBanner", () => {
  it("says a newer version is kept out by unsaved edits, and who saved it", () => {
    render(
      <LiveUpdateBanner newer={{ by: "ann@uni.nl", at, revision: 3, kept: true }} onDismiss={() => {}} alsoHere={[]} />,
    );
    expect(screen.getByRole("status").textContent).toMatch(
      /^ann@uni\.nl saved a newer version at 10:42.*\. Your unsaved changes are kept; when you save you choose whose to keep\.$/,
    );
  });

  it("says the editor took a newer version over, until dismissed", () => {
    const dismiss = vi.fn();
    render(<LiveUpdateBanner newer={{ by: null, at, revision: 3, kept: false }} onDismiss={dismiss} alsoHere={[]} />);
    expect(screen.getByRole("status").textContent).toMatch(/^Updated with someone's changes from 10:42/);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(dismiss).toHaveBeenCalled();
  });

  it("says who else is on the Questions page, and nothing when there is nothing to say", () => {
    const { container, rerender } = render(<LiveUpdateBanner newer={null} onDismiss={() => {}} alsoHere={[]} />);
    expect(container.textContent).toBe("");
    rerender(<LiveUpdateBanner newer={null} onDismiss={() => {}} alsoHere={[anna]} />);
    expect(container.textContent).toBe("Anna is also on the Questions page");
    expect(listNames(["Anna", "Ben", "Cas"])).toBe("Anna, Ben and Cas");
  });
});
