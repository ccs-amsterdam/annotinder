import { own, stopHolds, stopQuestions, stopScope, type StopItem, type VariableValue } from "@annotinder/contracts";
import type { Deployed } from "./deployed.js";
import type { Store } from "./store.js";
import type { StopAnswer } from "./types.js";

// Stopped units (contracts design/stop.ts): a stop item's rule holding for a
// unit's current answers, worked out from the answers whenever it is needed
// (picking, a save point, the status, the results), never stored, so a
// changed answer is taken into account at once. Test units ignore it: only
// the coder's own units' pools are closed to stopped units.

/** What stopped units are worked out with: the deployed design's loops, and its Random groups that give units. */
export type StopDesign = Pick<Deployed, "loops" | "conditionLinks">;

/** A stop item of the deployed design: its loop and its place there (`LoopInfo.stops`). */
export interface DeployedStop {
  loop: string;
  index: number;
  item: StopItem;
}

/** The deployed design's stop items, in design order. */
export function deployedStops(d: StopDesign): DeployedStop[] {
  return [...d.loops.values()].flatMap((info) =>
    info.stops.map(({ item }, index) => ({ loop: info.key, index, item })),
  );
}

/** The questions the deployed design's stop items ask about: the answers stopped units are worked out from. */
export function stopVariables(d: StopDesign): string[] {
  return [...new Set(deployedStops(d).flatMap((s) => stopQuestions(s.item)))];
}

/**
 * A coder's group for a stop with groups "own": their groups of the Random
 * groups that give units in the stop's loop (`name=value`, comma separated;
 * "" without such Random groups).
 */
export function stopGroup(d: StopDesign, loop: string, session: Record<string, string>): string {
  return (d.conditionLinks.get(loop) ?? []).map(({ name }) => `${name}=${own(session, name) ?? ""}`).join(",");
}

/** Coders' answers to the stop questions, per unit, and what holds for them. */
export class UnitStops {
  /** unitId -> sessionId -> their session values and answers. */
  private byUnit = new Map<
    number,
    Map<number, { session: Record<string, string>; answers: Record<string, VariableValue> }>
  >();
  private readonly stops: DeployedStop[];
  private cache = new Map<string, boolean>();

  constructor(
    private readonly d: StopDesign,
    rows: StopAnswer[],
  ) {
    this.stops = deployedStops(d);
    for (const row of rows) {
      let unit = this.byUnit.get(row.unitId);
      if (!unit) this.byUnit.set(row.unitId, (unit = new Map()));
      let coder = unit.get(row.sessionId);
      if (!coder) unit.set(row.sessionId, (coder = { session: row.session, answers: {} }));
      coder.answers[row.variable] = row.value;
    }
  }

  /** Whether a stop holds for a unit, counting the coders of `group` (null: every coder). */
  holds(stop: DeployedStop, unitId: number, group: string | null): boolean {
    const key = `${stop.loop}/${stop.index}/${unitId}/${group ?? ""}/${group === null}`;
    let found = this.cache.get(key);
    if (found === undefined) {
      const coders = [...(this.byUnit.get(unitId)?.values() ?? [])]
        .filter((c) => group === null || stopGroup(this.d, stop.loop, c.session) === group)
        .map((c) => c.answers);
      found = coders.length > 0 && stopHolds(stop.item, coders);
      this.cache.set(key, found);
    }
    return found;
  }

  /** The groups of the coders who answered a unit, for a stop's loop. */
  groups(stop: DeployedStop, unitId: number): string[] {
    const coders = [...(this.byUnit.get(unitId)?.values() ?? [])];
    return [...new Set(coders.map((c) => stopGroup(this.d, stop.loop, c.session)))];
  }

  /**
   * The stop that keeps a unit from a coder with these session values in a
   * loop, if any: one of the loop's, or of any loop with scope "all
   * blocks"; with groups "own", holding for the coder's group. `session`
   * null (the status): holding for any group.
   */
  stoppedIn(loop: string, unitId: number, session: Record<string, string> | null): DeployedStop | null {
    if (!this.byUnit.has(unitId)) return null;
    for (const stop of this.stops) {
      const scope = stopScope(stop.item);
      if (stop.loop !== loop && scope.blocks !== "all") continue;
      if (scope.groups === "all" ? this.holds(stop, unitId, null) : this.holdsForGroup(stop, unitId, session))
        return stop;
    }
    return null;
  }

  private holdsForGroup(stop: DeployedStop, unitId: number, session: Record<string, string> | null): boolean {
    if (session) return this.holds(stop, unitId, stopGroup(this.d, stop.loop, session));
    return this.groups(stop, unitId).some((group) => this.holds(stop, unitId, group));
  }

  /**
   * Every stop that holds, per unit: a stop for all groups once, one for
   * groups "own" once per group it holds for (the results).
   */
  all(): { unitId: number; loop: string; reason: string; group?: string }[] {
    return [...this.byUnit.keys()].flatMap((unitId) =>
      this.stops.flatMap((stop) => {
        const row = { unitId, loop: stop.loop, reason: stop.item.reason };
        if (stopScope(stop.item).groups === "all") return this.holds(stop, unitId, null) ? [row] : [];
        return this.groups(stop, unitId).flatMap((group) =>
          this.holds(stop, unitId, group) ? [{ ...row, group }] : [],
        );
      }),
    );
  }
}

/** The stopped units' state, read from the answers; null when the design has no stop items. */
export async function loadStops(
  d: StopDesign & { store: Store },
  store = d.store,
  unitId?: number,
): Promise<UnitStops | null> {
  const variables = stopVariables(d);
  if (variables.length === 0) return null;
  return new UnitStops(d, await store.stopAnswers({ variables, ...(unitId !== undefined ? { unitId } : {}) }));
}
