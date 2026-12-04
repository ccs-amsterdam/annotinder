// @vitest-environment happy-dom
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StudyPage } from "@annotinder/contracts";
import type { ResearcherApi } from "../api/httpResearcherApi";
import { PRESENCE_EVERY_MS, usePresenceHeartbeat } from "./presence";

// This researcher's presence: a heartbeat with the page, on their input,
// and leaving when the study's pages close.

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const press = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "a" }));

function client() {
  return {
    reportPresence: vi.fn<(tab: string, page: StudyPage) => Promise<void>>(async () => {}),
    leavePresence: vi.fn<(tab: string) => Promise<void>>(async () => {}),
  };
}

describe("usePresenceHeartbeat", () => {
  it("reports the page now, on input at most every 45 s, and a new page at once", () => {
    const api = client();
    const { rerender } = renderHook(({ page }) => usePresenceHeartbeat(api as unknown as ResearcherApi, page), {
      initialProps: { page: "Design" as StudyPage },
    });
    expect(api.reportPresence.mock.calls).toEqual([[expect.any(String), "Design"]]);
    vi.advanceTimersByTime(PRESENCE_EVERY_MS - 1000);
    press();
    expect(api.reportPresence).toHaveBeenCalledTimes(1);
    // Time alone is no activity
    vi.advanceTimersByTime(PRESENCE_EVERY_MS);
    expect(api.reportPresence).toHaveBeenCalledTimes(1);
    press();
    expect(api.reportPresence).toHaveBeenCalledTimes(2);
    rerender({ page: "Units" });
    expect(api.reportPresence.mock.calls.at(-1)).toEqual([expect.any(String), "Units"]);
    expect(api.leavePresence).not.toHaveBeenCalled();
  });

  it("leaves when the page closes and when the study's pages go", () => {
    const api = client();
    const { unmount } = renderHook(() => usePresenceHeartbeat(api as unknown as ResearcherApi, "Overview"));
    window.dispatchEvent(new Event("pagehide"));
    expect(api.leavePresence).toHaveBeenCalledTimes(1);
    // The tab that reported leaves
    expect(api.leavePresence.mock.calls[0]).toEqual([api.reportPresence.mock.calls[0]![0]]);
    unmount();
    expect(api.leavePresence).toHaveBeenCalledTimes(2);
    press();
    expect(api.reportPresence).toHaveBeenCalledTimes(1);
  });
});
