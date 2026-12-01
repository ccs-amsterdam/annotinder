// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ResearcherApiError, type ResearcherApi } from "../api/httpResearcherApi";
import { parseEvents, useStudyEvents } from "./studyEvents";

// Live updates in the client: the event stream read and parsed, and the
// study's queries asked again for what changed.

afterEach(cleanup);

describe("parseEvents", () => {
  it("reads complete events, leaves comments out and keeps what is still coming", () => {
    const text = 'retry: 3000\n\n: keep-alive\n\nevent: changed\ndata: {"a":\ndata: 1}\n\nevent: chan';
    expect(parseEvents(text)).toEqual({
      events: [{ event: "changed", data: '{"a":\n1}' }],
      retry: 3000,
      rest: "event: chan",
    });
  });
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

/** The study's pages (just the hook) with a client whose streams are `opened`, in order. */
function studyPage(opened: (() => Promise<Response>)[]) {
  const queryClient = new QueryClient();
  const invalidated = vi.spyOn(queryClient, "invalidateQueries");
  const client = { studyId: 7, openStudyEvents: vi.fn(() => opened.shift()?.() ?? new Promise(() => {})) };
  function Page() {
    useStudyEvents(client as unknown as ResearcherApi);
    return null;
  }
  render(
    <QueryClientProvider client={queryClient}>
      <Page />
    </QueryClientProvider>,
  );
  const keys = () => invalidated.mock.calls.map(([filters]) => filters?.queryKey);
  return { client, invalidated, keys };
}

describe("useStudyEvents", () => {
  it("asks again for the queries of what changed", async () => {
    const first = stream();
    const { keys } = studyPage([async () => first.response]);
    first.send('retry: 5000\n\nevent: changed\ndata: {"type":"changed","what":["links"],"by":{"via":"key"}}\n\n');
    await waitFor(() => expect(keys()).toEqual([["admin", "study", 7, "links"]]));
    // Unknown types and broken data: nothing
    first.send("event: presence\ndata: {}\n\nevent: changed\ndata: nonsense\n\n");
    first.send('event: changed\ndata: {"type":"changed","what":["study"]}\n\n');
    await waitFor(() => expect(keys()).toContainEqual(["admin", "studies"]));
    expect(keys()).toEqual([
      ["admin", "study", 7, "links"],
      ["admin", "study", 7],
      ["admin", "studies"],
      ["admin", "study", 7, "users"],
    ]);
  });

  it("connects again when the stream ends, and then asks again for all of the study", async () => {
    const first = stream();
    const second = stream();
    const { client, keys } = studyPage([async () => first.response, async () => second.response]);
    first.send("retry: 1\n\n");
    first.end();
    await waitFor(() => expect(client.openStudyEvents).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(keys()).toContainEqual(["admin", "study", 7, "designVersions"]));
    expect(keys()).toContainEqual(["admin", "study", 7, "sessions"]);
    expect(keys()).toContainEqual(["admin", "study", 7, "deployment"]);
  });

  it("stops when the server refuses (no access, logged out)", async () => {
    const refused = async () => Promise.reject(new ResearcherApiError(404, "Study not found"));
    const { client } = studyPage([refused, refused]);
    await new Promise((r) => setTimeout(r, 50));
    expect(client.openStudyEvents).toHaveBeenCalledTimes(1);
  });
});
