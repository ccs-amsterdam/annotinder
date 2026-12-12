import { describe, expect, it } from "vitest";
import { parseEvents } from "./eventStream";

// Reading Server-Sent Events (the study's stream, a coding session's): how
// they are followed is tested with each (admin/studyEvents.dom.test.tsx,
// studyRunner/useLiveUpdates.dom.test.tsx).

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
