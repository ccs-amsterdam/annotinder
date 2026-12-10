// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { GuideSample } from "./GuideSample";
import { GUIDE_FLOW } from "./guideSteps";

// Every step's picture: the real page, drawn from the sample study, with
// the part the step is about there to be marked.

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the guide's pictures", () => {
  for (const { step } of GUIDE_FLOW) {
    const sample = step.sample!;
    it(`#${step.id}: ${sample.page} (${sample.state}) draws${sample.mark ? ` with ${sample.mark} marked` : ""}`, async () => {
      const errors = vi.spyOn(console, "error");
      const { container } = render(<GuideSample sample={sample} />);
      if (sample.mark) {
        await waitFor(() => expect(container.querySelector(`[data-guide="${sample.mark}"]`)).not.toBeNull());
      } else if (sample.page === "Coding") {
        await waitFor(() => expect(screen.getByText("How old are you?")).toBeTruthy());
      } else {
        await waitFor(() => expect(container.textContent).not.toBe(""));
      }
      expect(errors).not.toHaveBeenCalled();
    });
  }
});
