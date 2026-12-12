// Listeners by key (a study): what is sent to a key reaches the listeners of
// that key only. In memory, as the event streams are (shared/studyEvents.ts,
// shared/coderEvents.ts).

export type Listener<Event> = (event: Event) => void;

export class Listeners<Key, Event> {
  private byKey = new Map<Key, Set<Listener<Event>>>();

  /** Calls `listener` with every event sent to `key` from now on; returns how to stop. */
  add(key: Key, listener: Listener<Event>): () => void {
    let set = this.byKey.get(key);
    if (!set) this.byKey.set(key, (set = new Set()));
    set.add(listener);
    return () => {
      set.delete(listener);
      if (set.size === 0 && this.byKey.get(key) === set) this.byKey.delete(key);
    };
  }

  /** Sends an event to the listeners of `key`. */
  send(key: Key, event: Event): void {
    for (const listener of this.byKey.get(key) ?? []) listener(event);
  }

  /** Whether `key` has listeners. */
  has(key: Key): boolean {
    return this.byKey.has(key);
  }
}
