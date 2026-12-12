import { setTimeout as sleep } from "node:timers/promises";
import type { Context } from "hono";
import { streamSSE, type SSEStreamingApi } from "hono/streaming";

// A Server-Sent Events response (the researchers' study stream,
// researcher/events.ts, and a coding session's, coderStream.ts). It starts
// with a `retry:` hint and the stream's first events; each event is
// `event: <type>` with the event as JSON. A comment every `keepAliveMs` keeps
// proxies from closing it (Cloudflare: after 100 s idle) and shows when the
// client is gone: a write to a closed connection ends the stream.

/** How long a client waits before connecting again (the `retry:` hint, ms). */
const RETRY_MS = 5000;

export interface EventStreamOptions<Event extends { type: string }> {
  keepAliveMs: number;
  /** Starts the events: `send` writes one to the stream. Returns how to stop. */
  subscribe: (send: (event: Event) => void) => () => void;
  /** What the stream starts with. */
  first?: Event[];
  /** Asked before each keep-alive: false ends the stream (e.g. its login ended). */
  allowed?: () => Promise<boolean>;
  /** Called once the stream ended, however it ended. */
  closed?: () => void;
}

/** The event stream's response; it runs until the client goes or `allowed` says no more. */
export function eventStream<Event extends { type: string }>(c: Context, options: EventStreamOptions<Event>): Response {
  // Nginx and the like: don't hold the events back
  c.header("X-Accel-Buffering", "no");
  return streamSSE(c, async (stream) => {
    try {
      await follow(stream, c.req.raw.signal, options);
    } finally {
      options.closed?.();
    }
  });
}

async function follow<Event extends { type: string }>(
  stream: SSEStreamingApi,
  request: AbortSignal,
  { keepAliveMs, subscribe, first = [], allowed }: EventStreamOptions<Event>,
): Promise<void> {
  const gone = new AbortController();
  stream.onAbort(() => gone.abort());
  request.addEventListener("abort", () => gone.abort());
  const send = (event: Event) => stream.writeSSE({ event: event.type, data: JSON.stringify(event) });
  const unsubscribe = subscribe((event) => void send(event));
  try {
    await stream.write(`retry: ${RETRY_MS}\n\n`);
    for (const event of first) await send(event);
    while (!gone.signal.aborted) {
      await sleep(keepAliveMs, undefined, { signal: gone.signal }).catch(() => {});
      if (gone.signal.aborted || (allowed && !(await allowed()))) return;
      await stream.write(": keep-alive\n\n");
    }
  } finally {
    unsubscribe();
  }
}
