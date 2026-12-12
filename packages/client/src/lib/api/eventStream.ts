// Live updates from the server (docs/client.md §2 and §7): a Server-Sent Events
// stream, followed until the page closes it. The researchers' study pages
// (admin/studyEvents.ts) and the coding screen (studyRunner/useLiveUpdates.ts)
// read theirs alike. Read with `fetch`, not `EventSource`: the requests carry
// this client's headers like any other (`x-annotinder`, the coder's link and
// URL parameters, development mode's `x-dev-role`).

/** Waits before connecting again: the server's `retry:` hint, doubled per failure up to `MAX_RETRY_MS`. */
const RETRY_MS = 5000;
const MAX_RETRY_MS = 60_000;

export interface StreamEvent {
  event: string;
  data: string;
}

/**
 * The complete Server-Sent Events in `text` (comments left out), the last
 * `retry:` hint if any, and what is left: the start of an event still coming.
 */
export function parseEvents(text: string): { events: StreamEvent[]; retry?: number; rest: string } {
  const blocks = text.replace(/\r\n?/g, "\n").split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: StreamEvent[] = [];
  let retry: number | undefined;
  for (const block of blocks) {
    let event = "message";
    const data: string[] = [];
    for (const line of block.split("\n")) {
      const at = line.indexOf(":");
      if (at === 0) continue;
      const field = at < 0 ? line : line.slice(0, at);
      const value = at < 0 ? "" : line.slice(at + 1).replace(/^ /, "");
      if (field === "event") event = value;
      else if (field === "data") data.push(value);
      else if (field === "retry" && /^\d+$/.test(value)) retry = Number(value);
    }
    if (data.length > 0) events.push({ event, data: data.join("\n") });
  }
  return { events, retry, rest };
}

/** An event's JSON, as `parse` reads it; null for broken data. */
function jsonOf<Event>(data: string, parse: (value: unknown) => Event | null): Event | null {
  try {
    return parse(JSON.parse(data));
  } catch {
    return null;
  }
}

/** Reads an open stream to its end, telling `onEvent` its events; returns the server's `retry:` hint, if any. */
async function readStream<Event>(
  res: Response,
  parse: EventStreamOptions<Event>["parse"],
  onEvent: (event: Event) => void,
): Promise<number | undefined> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let retry: number | undefined;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return retry;
    const parsed = parseEvents(text + decoder.decode(value, { stream: true }));
    text = parsed.rest;
    retry = parsed.retry ?? retry;
    for (const { event, data } of parsed.events) {
      const read = jsonOf(data, (value) => parse(event, value));
      if (read) onEvent(read);
    }
  }
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
  });

export interface EventStreamOptions<Event> {
  /** An event's content by its name, or null for one this client doesn't know (types a later server may add). */
  parse: (event: string, value: unknown) => Event | null;
  onEvent: (event: Event) => void;
  /** Connected again: events may have been missed meanwhile. */
  onReconnect: () => void;
  /** The stream opened (true), or ended or failed (false). */
  onOpen?: (open: boolean) => void;
  /** Whether a failure to open is for good (no access, the session is gone): no more tries. */
  refused: (err: unknown) => boolean;
  signal: AbortSignal;
}

/**
 * Follows a stream (`open` opens it) until `signal` aborts, connecting
 * again when it ends or fails (later and later while it keeps failing).
 * Stops for good when the server refuses (`refused`).
 */
export async function followEvents<Event>(
  open: (signal: AbortSignal) => Promise<Response>,
  { parse, onEvent, onReconnect, onOpen, refused, signal }: EventStreamOptions<Event>,
): Promise<void> {
  let retry = RETRY_MS;
  let failures = 0;
  for (let opened = 0; !signal.aborted;) {
    try {
      const res = await open(signal);
      if (opened++ > 0) onReconnect();
      failures = 0;
      onOpen?.(true);
      retry = (await readStream(res, parse, onEvent)) ?? retry;
    } catch (err) {
      if (signal.aborted) return;
      if (refused(err)) return;
      failures++;
    } finally {
      onOpen?.(false);
    }
    await wait(Math.min(retry * 2 ** failures, MAX_RETRY_MS), signal);
  }
}
