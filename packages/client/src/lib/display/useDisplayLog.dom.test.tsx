// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import type { DisplayEntry } from "@annotinder/contracts";
import { useDisplayLog } from "./hooks";

type Send = (entry: DisplayEntry) => Promise<void>;

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** The coding screen's display log, with what was sent; `show` changes how the screen looks. */
function logging(first: DisplayEntry | null, send: Send = async () => {}) {
  const sent: DisplayEntry[] = [];
  const record: Send = (entry) => {
    sent.push(entry);
    return send(entry);
  };
  const hook = renderHook(({ entry }) => useDisplayLog(record, entry), { initialProps: { entry: first } });
  return { sent, show: (entry: DisplayEntry | null) => hook.rerender({ entry }), unmount: hook.unmount };
}

const LIGHT: DisplayEntry = { keys: "numbers", theme: "light" };
const DARK: DisplayEntry = { ...LIGHT, theme: "dark" };

describe("recording how the coder's screen looks", () => {
  it("sends it when the session is loaded, once", () => {
    const { sent, show } = logging(null);
    expect(sent).toEqual([]);
    show(LIGHT);
    show({ ...LIGHT });
    expect(sent).toEqual([LIGHT]);
  });

  it("sends a change of keys or theme at once", () => {
    const { sent, show } = logging(LIGHT);
    show({ ...LIGHT, keys: "letters" });
    show({ ...LIGHT, keys: "letters", theme: "dark" });
    expect(sent.map((e) => [e.keys, e.theme])).toEqual([
      ["numbers", "light"],
      ["letters", "light"],
      ["letters", "dark"],
    ]);
  });

  it("an entry that couldn't be sent (offline) is sent again with the next change, at once", async () => {
    let online = false;
    const { sent, show } = logging(LIGHT, async () => {
      if (!online) throw new Error("offline");
    });
    await vi.advanceTimersByTimeAsync(0);
    online = true;
    show(DARK);
    expect(sent).toEqual([LIGHT, DARK]);
  });

  it("without a way to send (a preview), nothing happens", () => {
    const hook = renderHook(() => useDisplayLog(undefined, LIGHT));
    vi.advanceTimersByTime(10_000);
    hook.unmount();
  });
});
