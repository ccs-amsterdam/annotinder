import type { Present, StudyPage } from "@annotinder/contracts";
import type { StudyEvents } from "./studyEvents.js";

// Presence (docs/architecture.md §8.5): who is at work in a study, on which
// page. The web client sends a heartbeat on the researcher's input
// (`POST /study/:studyId/presence`, researcher/presence.ts); without one for
// `presenceMs` they are gone. Each change of who or where is a `presence`
// event on the study's stream. In memory, like the listeners: lost on a
// restart, and the next heartbeats bring it back.

interface Entry extends Present {
  /** Ends the entry `presenceMs` after the last heartbeat. */
  timer: NodeJS.Timeout;
}

/** Who is present in each study. */
export class StudyPresence {
  private studies = new Map<number, Map<number, Entry>>();

  constructor(private events: StudyEvents) {}

  /** A heartbeat: `user` is at work on `page`. An event if they are new or moved to another page. */
  here(studyId: number, user: { id: number; name: string }, page: StudyPage): void {
    let study = this.studies.get(studyId);
    if (!study) this.studies.set(studyId, (study = new Map()));
    const was = study.get(user.id);
    if (was) clearTimeout(was.timer);
    const timer = setTimeout(() => this.left(studyId, user.id), this.events.presenceMs);
    timer.unref();
    const stays = was !== undefined && was.page === page && was.name === user.name;
    study.set(user.id, { user: user.id, name: user.name, page, since: stays ? was.since : new Date(), timer });
    if (!stays) this.publish(studyId);
  }

  /** `user` left the study's pages (or their heartbeats stopped): an event if they were present. */
  left(studyId: number, userId: number): void {
    const study = this.studies.get(studyId);
    const was = study?.get(userId);
    if (!study || !was) return;
    clearTimeout(was.timer);
    study.delete(userId);
    if (study.size === 0) this.studies.delete(studyId);
    this.publish(studyId);
  }

  /** Who is present in the study, but `except` (the user a stream is for). */
  who(studyId: number, except?: number): Present[] {
    const study = this.studies.get(studyId);
    if (!study) return [];
    return [...study.values()]
      .filter((e) => e.user !== except)
      .map(({ user, name, page, since }) => ({ user, name, page, since }));
  }

  private publish(studyId: number): void {
    this.events.send(studyId, { type: "presence", who: this.who(studyId) });
  }
}
