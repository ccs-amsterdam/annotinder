import { STUDY_TOPICS, type ChangedVia, type StudyEvent, type StudyTopic } from "@annotinder/contracts";

// Live updates (docs/architecture.md §8.5): what changed in a study, for the
// researcher pages that show it (`GET /study/:studyId/events`,
// researcher/events.ts). Who publishes:
// - researcher writes, by their path (`changedTopics`; the middleware
//   `publishStudyChanges` in researcher/events.ts), from the web client or a
//   key; code that changes a study without a request to `/study/...` (e.g.
//   MCP tools) publishes the same way, with `changedTopics` of the path it
//   stands in for;
// - coders at work: `results`, at most once per `coderActivityMs` per study
//   (coder.ts);
// - a server admin's change of a study (researcher/admin.studies.ts).
//
// In process: the server is one process. If it ever runs as several, this
// becomes Postgres LISTEN/NOTIFY (`publish` a NOTIFY on a channel, each
// process LISTENs and calls its own listeners), with the same events.

export type StudyListener = (event: StudyEvent) => void;

/**
 * `coderActivityMs`: coders' answers and sessions are at most one `results`
 * event per study this often. `keepAliveMs`: how often an open stream gets a
 * comment, and its credentials are checked again (researcher/events.ts).
 * `presenceMs`: how long a researcher stays present after their last
 * heartbeat (shared/presence.ts; the client sends one at most every 45 s).
 */
export interface StudyEventsOptions {
  coderActivityMs: number;
  keepAliveMs: number;
  presenceMs: number;
}

export const DEFAULT_STUDY_EVENTS: StudyEventsOptions = {
  coderActivityMs: 5000,
  keepAliveMs: 25_000,
  presenceMs: 90_000,
};

/**
 * The topics a researcher write changes, by its path under
 * `/study/:studyId` (`""`: the study itself): the first prefix that matches.
 * A write that matches none changes everything (a new route is never missed).
 */
const WRITE_TOPICS: [prefix: string, topics: StudyTopic[]][] = [
  // A preview link and a results export change nothing others see; checking a deploy and
  // searching the deletion log only read
  ["/deployment/preview", []],
  ["/deployment/check", []],
  ["/results/export", []],
  ["/coders/deletions/search", []],
  // Presence is its own event (shared/presence.ts)
  ["/presence", []],
  // Deploying: the design version becomes read only, links follow it, the first deploy fixes who codes
  ["/deployment", ["deployment", "design", "links", "units", "coders", "study"]],
  // The keys that reach the study are those of its team
  ["/users", ["study", "keys"]],
  ["/design", ["design"]],
  // Uploads and fields may make a new draft design version (its fields)
  ["/units", ["units", "design"]],
  // A column with a role is a unit field too
  ["/sets", ["units", "design"]],
  // Deleting coders deletes their answers: their units' counts and the deployment's status change too
  ["/coders/delete", ["coders", "results", "units", "deployment"]],
  ["/coders", ["coders", "results"]],
  ["/sessions", ["coders", "results"]],
  ["/links", ["links"]],
  ["/recruiter", ["links"]],
  // Which units coders get: shown with the coders, and what deploying would change
  ["/distribution", ["coders", "design"]],
  ["/annotations", ["results"]],
  ["/key-settings", ["keys"]],
  ["/keys", ["keys"]],
];

/** The topics a write to `/study/:studyId<path>` changes. */
export function changedTopics(path: string): StudyTopic[] {
  if (path === "" || path === "/") return ["study"];
  const match = WRITE_TOPICS.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`));
  return match ? match[1] : [...STUDY_TOPICS];
}

/** The listeners of each study, and the publishing of events to them. */
export class StudyEvents {
  private listeners = new Map<number, Set<StudyListener>>();
  /** Studies with a coders' `results` event waiting to be sent. */
  private coderTimers = new Map<number, NodeJS.Timeout>();

  constructor(private options: StudyEventsOptions = DEFAULT_STUDY_EVENTS) {}

  get keepAliveMs(): number {
    return this.options.keepAliveMs;
  }

  get presenceMs(): number {
    return this.options.presenceMs;
  }

  /** Calls `listener` with every event of the study from now on; returns how to stop. */
  subscribe(studyId: number, listener: StudyListener): () => void {
    let set = this.listeners.get(studyId);
    if (!set) this.listeners.set(studyId, (set = new Set()));
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0 && this.listeners.get(studyId) === set) this.listeners.delete(studyId);
    };
  }

  /** Tells the study's listeners that `what` changed (nothing: no event). */
  publish(studyId: number, what: StudyTopic[], via?: ChangedVia): void {
    if (what.length > 0) this.send(studyId, { type: "changed", what, ...(via ? { by: { via } } : {}) });
  }

  /** Sends an event to the study's listeners (e.g. presence, shared/presence.ts). */
  send(studyId: number, event: StudyEvent): void {
    for (const listener of this.listeners.get(studyId) ?? []) listener(event);
  }

  /**
   * Coders answered, or started or ended a session: `results`, once
   * `coderActivityMs` after the first such change (many coders at once are
   * one event). Nothing while nobody listens.
   */
  coderActivity(studyId: number): void {
    if (!this.listeners.has(studyId) || this.coderTimers.has(studyId)) return;
    const timer = setTimeout(() => {
      this.coderTimers.delete(studyId);
      this.publish(studyId, ["results"], "coder");
    }, this.options.coderActivityMs);
    timer.unref();
    this.coderTimers.set(studyId, timer);
  }
}
