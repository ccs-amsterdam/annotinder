import {
  groupValueName,
  own,
  stopHolds,
  stopQuestions,
  stopScope,
  type StopFor,
  type StopItem,
  type VariableValue,
} from "@annotinder/contracts";
import type { Deployed } from "./deployed.js";
import type { Store } from "./store.js";
import type { StopAnswer } from "./types.js";

// Stopped units (contracts design/stop.ts): a stop item's rule holding for a
// unit's current answers, worked out from the answers whenever it is needed
// (picking, a save point, the status, the results), never stored, so a
// changed answer is taken into account at once. Test units ignore it: only
// the coder's own units' pools are closed to stopped units.

/** What stopped units are worked out with: the deployed design's loops, and the group sets. */
export type StopDesign = Pick<Deployed, "loops" | "groupSets">;

/** A stop item of the deployed design: its loop and its place there (`LoopInfo.stops`). */
export interface DeployedStop {
  loop: string;
  index: number;
  item: StopItem;
}

/** The deployed design's stop items, in design order. */
function deployedStops(d: StopDesign): DeployedStop[] {
  return [...d.loops.values()].flatMap((info) =>
    info.stops.map(({ item }, index) => ({ loop: info.key, index, item })),
  );
}

/** The questions the deployed design's stop items ask about: the answers stopped units are worked out from. */
function stopVariables(d: StopDesign): string[] {
  return [...new Set(deployedStops(d).flatMap((s) => stopQuestions(s.item)))];
}

/**
 * A coder's group for a stop for their group: their groups in the group
 * sets (`set=group`, comma separated; "" without group sets). The same in
 * every loop.
 */
function stopGroup(d: StopDesign, session: Record<string, string>): string {
  return d.groupSets.map((set) => `${set}=${own(session, groupValueName(set)) ?? ""}`).join(",");
}

/**
 * For whom a stop item stops the unit, in this design: for the coder's
 * group without group sets is for everyone (every coder is in the one group).
 */
function stopFor(d: StopDesign, item: StopItem): StopFor {
  const whom = stopScope(item).for;
  return whom === "group" && d.groupSets.length === 0 ? "everyone" : whom;
}

/** Whose answers count for a stop: every coder's (null), those of a group's coders, or one coder's. */
type Counted = null | { group: string } | { sessionId: number };

/** Whose answers count for a stop item, for a coder (`scope.for`). */
export function countedFor(
  d: StopDesign,
  item: StopItem,
  coder: { sessionId: number; session: Record<string, string> },
): Counted {
  const whom = stopFor(d, item);
  if (whom === "group") return { group: stopGroup(d, coder.session) };
  return whom === "me" ? { sessionId: coder.sessionId } : null;
}

/** A coder who answered a unit: their session values and answers. */
interface UnitCoder {
  session: Record<string, string>;
  answers: Record<string, VariableValue>;
}

/** Coders' answers to the stop questions, per unit, and what holds for them. */
export class UnitStops {
  /** unitId -> sessionId -> their session values and answers. */
  private byUnit = new Map<number, Map<number, UnitCoder>>();
  private readonly stops: DeployedStop[];
  /** Loop key -> its place in the design. */
  private readonly loopOrder: Map<string, number>;
  private cache = new Map<string, boolean>();

  constructor(
    private readonly d: StopDesign,
    rows: StopAnswer[],
  ) {
    this.stops = deployedStops(d);
    this.loopOrder = new Map([...d.loops.keys()].map((key, i) => [key, i]));
    for (const row of rows) {
      let unit = this.byUnit.get(row.unitId);
      if (!unit) this.byUnit.set(row.unitId, (unit = new Map()));
      let coder = unit.get(row.sessionId);
      if (!coder) unit.set(row.sessionId, (coder = { session: row.session, answers: {} }));
      coder.answers[row.variable] = row.value;
    }
  }

  /** Whether a stop holds for a unit, counting the answers of `counted`. */
  holds(stop: DeployedStop, unitId: number, counted: Counted): boolean {
    const key = `${stop.loop}/${stop.index}/${unitId}/${JSON.stringify(counted)}`;
    let found = this.cache.get(key);
    if (found === undefined) {
      const coders = [...(this.byUnit.get(unitId) ?? [])]
        .filter(([sessionId, c]) => this.counts(counted, sessionId, c))
        .map(([, c]) => c.answers);
      found = coders.length > 0 && stopHolds(stop.item, coders);
      this.cache.set(key, found);
    }
    return found;
  }

  private counts(counted: Counted, sessionId: number, coder: UnitCoder): boolean {
    if (counted === null) return true;
    if ("sessionId" in counted) return sessionId === counted.sessionId;
    return stopGroup(this.d, coder.session) === counted.group;
  }

  /** The groups of the coders who answered a unit, for a stop's loop. */
  private groups(stop: DeployedStop, unitId: number): string[] {
    const coders = [...(this.byUnit.get(unitId)?.values() ?? [])];
    return [...new Set(coders.map((c) => stopGroup(this.d, c.session)))];
  }

  /**
   * The stop that keeps a unit from a coder with these session values in a
   * loop, if any: one of the loop's, or of any loop with scope "all
   * blocks"; for the group, holding for the coder's group. `session`
   * null (the status): holding for any group. Stops for me are the
   * coder's own (`skippedFor`).
   */
  stoppedIn(loop: string, unitId: number, session: Record<string, string> | null): DeployedStop | null {
    if (!this.byUnit.has(unitId)) return null;
    for (const stop of this.stops) {
      const scope = { ...stopScope(stop.item), for: stopFor(this.d, stop.item) };
      if (scope.for === "me" || (stop.loop !== loop && scope.blocks !== "all")) continue;
      if (scope.for === "everyone" ? this.holds(stop, unitId, null) : this.holdsForGroup(stop, unitId, session))
        return stop;
    }
    return null;
  }

  private holdsForGroup(stop: DeployedStop, unitId: number, session: Record<string, string> | null): boolean {
    if (session) return this.holds(stop, unitId, { group: stopGroup(this.d, session) });
    return this.groups(stop, unitId).some((group) => this.holds(stop, unitId, { group }));
  }

  /** Whether a stop for me in an earlier loop holds for the coder's own answers to a unit: they skip it in `loop`. */
  skippedFor(loop: string, unitId: number, sessionId: number): boolean {
    if (!this.byUnit.get(unitId)?.has(sessionId)) return false;
    const at = this.loopOrder.get(loop) ?? -1;
    return this.stops.some(
      (stop) =>
        stopFor(this.d, stop.item) === "me" &&
        (this.loopOrder.get(stop.loop) ?? Infinity) < at &&
        this.holds(stop, unitId, { sessionId }),
    );
  }

  /**
   * Every stop that holds, per unit: a stop for everyone once, one for the
   * group once per group it holds for (the results). A stop for me is a
   * coder's own: not listed.
   */
  all(): { unitId: number; loop: string; reason: string; group?: string }[] {
    return [...this.byUnit.keys()].flatMap((unitId) =>
      this.stops.flatMap((stop) => {
        const row = { unitId, loop: stop.loop, reason: stop.item.reason };
        const whom = stopFor(this.d, stop.item);
        if (whom === "me") return [];
        if (whom === "everyone") return this.holds(stop, unitId, null) ? [row] : [];
        return this.groups(stop, unitId).flatMap((group) =>
          this.holds(stop, unitId, { group }) ? [{ ...row, group }] : [],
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
