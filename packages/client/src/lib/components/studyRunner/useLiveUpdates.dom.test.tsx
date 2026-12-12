// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { CoderApiError, type CoderApi } from "../../api/httpCoderApi";
import type { StudyManager } from "../../studyManager/StudyManager";
import type { StudyManagerSnapshot } from "../../studyManager/types";
import { coderEvent, useLiveUpdates } from "./useLiveUpdates";

// Live updates on the coding screen: the session's stream read, each event
// passed to the manager, and connecting again after a gap.

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** An event stream the test writes to. */
function stream() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (controller = c) });
  return {
    response: new Response(body, { headers: { "content-type": "text/event-stream" } }),
    send: (text: string) => controller.enqueue(new TextEncoder().encode(text)),
    end: () => controller.close(),
  };
}

type Phase = StudyManagerSnapshot["phase"];

/** The hook on a coding screen whose streams are `opened`, in order; its manager's updates. */
function codingScreen(opened: (() => Promise<Response>)[], phase: Phase = "unit_variable", enabled = true) {
  const manager = { liveUpdate: vi.fn<(what: string) => Promise<void>>(async () => {}) };
  const coderApi = {
    openEvents: vi.fn<(signal: AbortSignal) => Promise<Response>>(
      () => opened.shift()?.() ?? new Promise<Response>(() => {}),
    ),
  };
  const hook = renderHook(
    ({ phase, quit }: { phase: Phase; quit: boolean }) =>
      useLiveUpdates(manager as unknown as StudyManager, coderApi as unknown as CoderApi, { phase, quit }, enabled),
    { initialProps: { phase, quit: false } },
  );
  const updates = () => manager.liveUpdate.mock.calls.map(([what]) => what);
  return { ...hook, coderApi, updates };
}

describe("coderEvent", () => {
  it("reads the events this client knows, under their own name", () => {
    expect(coderEvent("access", { type: "access", change: "blocked" })).toEqual({ type: "access", change: "blocked" });
    expect(coderEvent("units", { type: "units" })).toEqual({ type: "units" });
    expect(coderEvent("units", { type: "deployed" })).toBeNull();
    expect(coderEvent("comments", { type: "comments" })).toBeNull();
    expect(coderEvent("access", { type: "access", change: "maybe" })).toBeNull();
  });
});

describe("useLiveUpdates", () => {
  it("passes each event to the manager, and says while the stream is open", async () => {
    const first = stream();
    const { result, updates } = codingScreen([async () => first.response]);
    await waitFor(() => expect(result.current).toBe(true));
    first.send('retry: 5000\n\nevent: access\ndata: {"type":"access","change":"paused"}\n\n');
    first.send('event: units\ndata: {"type":"units"}\n\nevent: later\ndata: {}\n\nevent: deployed\ndata: nonsense\n\n');
    first.send('event: deployed\ndata: {"type":"deployed"}\n\n');
    await waitFor(() => expect(updates()).toEqual(["access", "units", "deployed"]));
  });

  it("connects again when the stream ends, then asks the manager once", async () => {
    const first = stream();
    const second = stream();
    const { result, coderApi, updates } = codingScreen([async () => first.response, async () => second.response]);
    first.send("retry: 1\n\n");
    await waitFor(() => expect(result.current).toBe(true));
    first.end();
    await waitFor(() => expect(coderApi.openEvents).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(updates()).toEqual(["reconnected"]));
    expect(result.current).toBe(true);
  });

  it("tries again later when the server is full, and stops when the session is gone", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const full = async () => Promise.reject(new CoderApiError("Full", 503, "streams_full"));
    const gone = async () => Promise.reject(new CoderApiError("Nothing here", 404, "link_not_found"));
    const { result, coderApi } = codingScreen([full, gone, full]);
    await waitFor(() => expect(coderApi.openEvents).toHaveBeenCalledTimes(1));
    expect(result.current).toBe(false);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(coderApi.openEvents).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(coderApi.openEvents).toHaveBeenCalledTimes(2);
  });

  it("starts once the session is loaded, not in a preview, and ends when the coder quits", async () => {
    const preview = codingScreen([], "unit_variable", false);
    const loading = codingScreen([], "loading");
    await new Promise((r) => setTimeout(r, 20));
    expect(preview.coderApi.openEvents).not.toHaveBeenCalled();
    expect(loading.coderApi.openEvents).not.toHaveBeenCalled();
    loading.rerender({ phase: "user_variable", quit: false });
    await waitFor(() => expect(loading.coderApi.openEvents).toHaveBeenCalledTimes(1));
    // A reload after a change keeps the stream
    loading.rerender({ phase: "loading", quit: false });
    loading.rerender({ phase: "user_variable", quit: false });
    const signal = loading.coderApi.openEvents.mock.calls[0]![0];
    expect(signal.aborted).toBe(false);
    loading.rerender({ phase: "finished", quit: true });
    expect(signal.aborted).toBe(true);
  });
});
