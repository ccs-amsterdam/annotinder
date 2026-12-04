import type { Present, StudyPage } from "@annotinder/contracts";
import type { StudyEvents } from "./studyEvents.js";

// Presence (docs/architecture.md §8.5): who is at work in a study, on which
// page. The web client sends a heartbeat on the researcher's input
// (`POST /study/:studyId/presence`, researcher/presence.ts), per browser
// tab; without one for `presenceMs` the tab is gone. A user with several
// tabs is one entry: the tab that sent last. Each change of who or where
// is a `presence` event on the study's stream. In memory, like the
// listeners: lost on a restart, and the next heartbeats bring it back.

interface Entry extends Present {
  /** When the tab's last heartbeat came (ms), to show the latest of a user's tabs. */
  at: number;
  /** Ends the entry `presenceMs` after the last heartbeat. */
  timer: NodeJS.Timeout;
}

/** A user's tab: their id and the tab's (a user can't end another's). */
const tabKey = (userId: number, tab: string) => `${userId} ${tab}`;

/** Who is present in each study, per tab. */
export class StudyPresence {
  private studies = new Map<number, Map<string, Entry>>();

  constructor(private events: StudyEvents) {}

  /** A heartbeat: `user` is at work on `page` in `tab`. An event if who or where changed. */
  here(studyId: number, user: { id: number; name: string }, tab: string, page: StudyPage): void {
    const before = this.shown(studyId);
    let study = this.studies.get(studyId);
    if (!study) this.studies.set(studyId, (study = new Map()));
    const key = tabKey(user.id, tab);
    const was = study.get(key);
    if (was) clearTimeout(was.timer);
    const timer = setTimeout(() => this.left(studyId, user.id, tab), this.events.presenceMs);
    timer.unref();
    const stays = was !== undefined && was.page === page && was.name === user.name;
    const since = stays ? was.since : new Date();
    study.set(key, { user: user.id, name: user.name, page, since, at: Date.now(), timer });
    if (this.shown(studyId) !== before) this.publish(studyId);
  }

  /** `user`'s tab left the study's pages (or its heartbeats stopped): an event if who or where changed. */
  left(studyId: number, userId: number, tab: string): void {
    const study = this.studies.get(studyId);
    const was = study?.get(tabKey(userId, tab));
    if (!study || !was) return;
    const before = this.shown(studyId);
    clearTimeout(was.timer);
    study.delete(tabKey(userId, tab));
    if (study.size === 0) this.studies.delete(studyId);
    if (this.shown(studyId) !== before) this.publish(studyId);
  }

  /** Who is present in the study, each user once (their latest tab), but `except` (the user a stream is for). */
  who(studyId: number, except?: number): Present[] {
    const latest = new Map<number, Entry>();
    for (const entry of this.studies.get(studyId)?.values() ?? [])
      if (entry.at >= (latest.get(entry.user)?.at ?? 0)) latest.set(entry.user, entry);
    return [...latest.values()]
      .filter((e) => e.user !== except)
      .map(({ user, name, page, since }) => ({ user, name, page, since }));
  }

  /** What the study's streams were told, to compare. */
  private shown(studyId: number): string {
    return JSON.stringify(this.who(studyId));
  }

  private publish(studyId: number): void {
    this.events.send(studyId, { type: "presence", who: this.who(studyId) });
  }
}
