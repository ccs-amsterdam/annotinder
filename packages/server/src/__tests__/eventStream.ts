import type { PresenceEvent, StudyEvent } from "@annotinder/contracts";

// Reading `GET /study/:studyId/events` in tests (studyEvents.test.ts, coder.liveUpdates.test.ts).

/** An event stream's response, read as text as it comes. */
export function reading(res: Response) {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let ended = false;
  let pending: Promise<void> | null = null;
  const pull = () =>
    (pending ??= reader.read().then(({ value, done }) => {
      pending = null;
      if (done) ended = true;
      else text += decoder.decode(value);
    }));
  return {
    get text() {
      return text;
    },
    /** Waits (up to `ms`) until the text so far passes `test`; whether it did. */
    async until(test: (text: string) => boolean, ms = 2000): Promise<boolean> {
      const deadline = Date.now() + ms;
      while (!test(text) && !ended) {
        const left = deadline - Date.now();
        if (left <= 0) return false;
        const timedOut = await Promise.race([
          pull().then(() => false),
          new Promise<boolean>((r) => setTimeout(() => r(true), left)),
        ]);
        if (timedOut) return false;
      }
      return test(text);
    },
    get ended() {
      return ended;
    },
    close: () => reader.cancel(),
  };
}

/** The `changed` events in the text. */
export const events = (text: string): StudyEvent[] =>
  [...text.matchAll(/^event: changed\ndata: (.*)$/gm)].map((m) => JSON.parse(m[1]!) as StudyEvent);

/** Who is present (names and pages) per `presence` event in the text. */
export const presences = (text: string): string[][] =>
  [...text.matchAll(/^event: presence\ndata: (.*)$/gm)].map((m) =>
    (JSON.parse(m[1]!) as PresenceEvent).who.map((p) => `${p.name} ${p.page}`),
  );
