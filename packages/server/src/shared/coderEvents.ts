import type { CoderEvent } from "@annotinder/contracts";
import { HttpError } from "./http.js";
import { Listeners } from "./listeners.js";
import type { StudyEvents } from "./studyEvents.js";

// Live updates for coders (docs/architecture.md §8.5): what changed for the
// coders of a study, for the coding screens that are open
// (`GET /d/<deployment>/events`, coderStream.ts). An event names what
// changed, never answers or units: the client asks again. Who publishes,
// where it happens:
// - `access`: blocking and unblocking coders (researcher/coders.ts
//   `coders/update`), pausing and resuming the study (researcher/deployment.ts);
// - `units`: coders moved to other units (`coders/update`);
// - `deployed`: a new version (researcher/deployment.ts). Units and the
//   Keep / Move / Block answers applied at a deploy come with it.
//
// It also knows which coders have a stream open: the Coders page shows them
// as coding now, and hears of changes as a `coders` study event (throttled,
// shared/studyEvents.ts). In memory, as the researchers' events: with several
// server processes this becomes Postgres LISTEN/NOTIFY.

/** The most coding screens one coder has open at once (tabs, devices). */
export const MAX_STREAMS_PER_CODER = 10;

/** The default of `ANNOTINDER_CODER_STREAMS`: the most coder streams open at once on the server. */
export const DEFAULT_CODER_STREAMS = 5000;

/** An event for the coders of a study: all of them, or those in `to`. */
interface Addressed {
  event: CoderEvent;
  to?: ReadonlySet<string>;
}

/** One open coding screen: `listen` starts its events, and returns how to end the stream. */
export interface CoderStream {
  listen(send: (event: CoderEvent) => void): () => void;
}

export class CoderEvents {
  private listeners = new Listeners<number, Addressed>();
  /** Per study, the coders with a stream open, and how many each. */
  private coding = new Map<number, Map<string, number>>();
  private total = 0;

  constructor(
    private studyEvents: StudyEvents,
    /** The most streams open at once (`ANNOTINDER_CODER_STREAMS`). */
    readonly maxStreams = DEFAULT_CODER_STREAMS,
  ) {}

  /** How many coder streams are open. */
  get openStreams(): number {
    return this.total;
  }

  /**
   * A stream for `coder` (their id in the study): counted from now until the
   * function its `listen` returns is called. 503 `streams_full` at the
   * server's maximum, 429 `too_many_streams` at the coder's: the client
   * checks now and then instead.
   */
  open(studyId: number, coder: string): CoderStream {
    if (this.total >= this.maxStreams)
      throw new HttpError(503, "The server has as many live update streams open as it allows", "streams_full");
    if ((this.coding.get(studyId)?.get(coder) ?? 0) >= MAX_STREAMS_PER_CODER)
      throw new HttpError(429, "Too many live update streams: close some of this study's tabs", "too_many_streams");
    this.count(studyId, coder, 1);
    return {
      listen: (send) => {
        const stop = this.listeners.add(studyId, ({ event, to }) => {
          if (!to || to.has(coder)) send(event);
        });
        return () => {
          stop();
          this.count(studyId, coder, -1);
        };
      },
    };
  }

  /** Sends an event to the open streams of the study's coders: all, or those named. */
  send(studyId: number, event: CoderEvent, coders?: readonly string[]): void {
    if (coders?.length === 0) return;
    this.listeners.send(studyId, { event, ...(coders ? { to: new Set(coders) } : {}) });
  }

  /** Whether the coder has a stream open: the coding screen. */
  isCodingNow(studyId: number, coder: string): boolean {
    return this.coding.get(studyId)?.has(coder) ?? false;
  }

  /** Counts a stream in (`by` 1) or out (-1); tells the study's pages when a coder starts or stops coding now. */
  private count(studyId: number, coder: string, by: 1 | -1): void {
    this.total += by;
    let study = this.coding.get(studyId);
    if (!study) this.coding.set(studyId, (study = new Map()));
    const streams = (study.get(coder) ?? 0) + by;
    if (streams > 0) study.set(coder, streams);
    else study.delete(coder);
    if (study.size === 0) this.coding.delete(studyId);
    if (streams === (by > 0 ? 1 : 0)) this.studyEvents.codingNowChanged(studyId);
  }
}
