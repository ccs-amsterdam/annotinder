import { DEFAULT_RATE, type CoderUnitResponse } from "@annotinder/contracts";
import { HttpError } from "../shared/http.js";
import { Codings, UnitPool, pickNext, type MainPool, type TestUnitPlacement } from "./distribution.js";
import type { Store } from "./store.js";
import type { Coder, Coding, Lease, Unit } from "./types.js";
import { type LoopInfo } from "./designItems.js";
import { codingsOf, type Deployed } from "./deployed.js";
import {
  drawnUnits,
  expectedUnits,
  fixedUnits,
  maxUnitsOf,
  queueCodings,
  routeOf,
  routeQueues,
  testUnits,
  wayOf,
  type Route,
} from "./shares.js";
import { assignGroups } from "./groups.js";
import { coderUnit, getUnits, markServed } from "./coderUnit.js";
import { assertOpen } from "./sessionEnd.js";
import { loadStops, type UnitStops } from "./stops.js";
import { drawUnitConditions } from "./experiments.js";

// A coder's next units in a loop; divided units picked under a lock, counting every coder.

const PLACEMENTS = { first: "before", last: "after", spread: "spread", rate: "rate" } as const;

/** A route's pools, with the state they were loaded with. */
interface Routed {
  /** The coder's own units: those handed out whole, then the queues. */
  mains: MainPool[];
  /** The test units' pools besides the coder's own units: practice, overlap, check (in that order of precedence). */
  extras: TestUnitPlacement[];
  /** The coder's codings in the loop. */
  codings: Codings;
}

/** One coder's request for units from a loop (`pick`). */
interface PickRequest {
  coder: Coder;
  info: LoopInfo;
  route: Route;
  count: number;
}

export interface PickWaiter {
  request: PickRequest;
  resolve: (units: Unit[]) => void;
  reject: (error: unknown) => void;
}

/** At most this many requests picked in one turn of the lock on divided units (a turn is one transaction). */
const MAX_PICKS_PER_TURN = 50;

/**
 * The waiting requests for the next turn, in order, taken off `queue`. A
 * coder's second request waits for a later turn: asked again, a coder gets
 * the units they hold, which a turn knows only once it's over.
 */
function takeTurn(queue: PickWaiter[]): PickWaiter[] {
  const turn: PickWaiter[] = [];
  const coders = new Set<number>();
  for (let i = 0; i < queue.length && turn.length < MAX_PICKS_PER_TURN;) {
    const sessionId = queue[i]!.request.coder.sessionId;
    if (coders.has(sessionId)) {
      i++;
      continue;
    }
    coders.add(sessionId);
    turn.push(...queue.splice(i, 1));
  }
  return turn;
}

/**
 * What a turn reads once for all its requests: the codings, the leases, each
 * queue's codings (built when first needed), and the stopped units (null:
 * the design has no stop items).
 */
interface TurnState {
  rows: Coding[];
  leases: Lease[];
  queueCodings: Map<string, Codings>;
  stops: UnitStops | null;
}

/**
 * The units a coder doesn't get in a loop: stopped ones (stops.ts) they have
 * no answers for (`answered`), and those a stop for me skips for them. Units
 * they answered, finished or hold a lease on stay theirs.
 */
function closedUnits(state: TurnState, request: PickRequest, answered: ReadonlySet<number>) {
  const { stops } = state;
  if (!stops) return undefined;
  const { info, coder } = request;
  return (unitId: number) =>
    stops.skippedFor(info.key, unitId, coder.sessionId) ||
    (!answered.has(unitId) && stops.stoppedIn(info.key, unitId, coder.session) !== null);
}

/** A route's pools, working on the turn's codings and leases; `answered`: the units the coder has answers for. */
function pools(d: Deployed, request: PickRequest, state: TurnState, answered: ReadonlySet<number>): Routed {
  const { coder, info, route } = request;
  const closed = closedUnits(state, request, answered);
  const codings = codingsOf(state.rows.filter((r) => r.loop === info.key && r.sessionId === coder.sessionId));
  const perCoder = d.spec.divide?.unitsPerCoder;
  const queues = routeQueues(route).map((queue): MainPool => {
    let shared = state.queueCodings.get(queue.key);
    if (!shared) state.queueCodings.set(queue.key, (shared = queueCodings(state.rows, queue)));
    const pool = new UnitPool(queue.key, queue.units, queue.rule, shared, closed);
    pool.loadLeases(
      state.leases.filter((l) => l.set === queue.key).map((l) => ({ ...l, expires: new Date(l.expires).getTime() })),
    );
    return { pool, maxUnits: maxUnitsOf(d, coder), minUnits: perCoder?.min };
  });
  const extras = testUnits(route).map((s): TestUnitPlacement => ({
    pool: new UnitPool(s.set, s.units, null, codings),
    placement: PLACEMENTS[s.placement],
    ...(s.placement === "rate" ? { every: s.every ?? DEFAULT_RATE, rest: s.rest ?? "end" } : {}),
  }));
  const fixed = fixedUnits(route);
  const mains =
    fixed.length > 0 ? [{ pool: new UnitPool(route.share.key, fixed, null, codings, closed) }, ...queues] : queues;
  return { mains, extras, codings };
}

/**
 * A coder enters a loop: at their first unit block, a coder without groups
 * gets them (groups.ts), which select their units. Marks the
 * coder as having reached the loop (`coder_sessions.assignments`, for the
 * progress counts), with, for divided units, which parts are drawn here and
 * the units drawn in earlier loops (`drawnUnits`). A session without a
 * value it needs (a coder with a set of their own who has no units in
 * `coder_set`) gets 409 `not_assigned`.
 */
async function enterLoop(d: Deployed, coder: Coder, info: LoopInfo): Promise<Route> {
  await assignGroups(d, coder);
  const route = routeOf(d, coder, info);
  if (!route) throw new HttpError(409, "No units are assigned to you yet: ask the researcher", "not_assigned");
  if (coder.assignments[info.key]) return route;
  const divided = wayOf(d) === "divided";
  const drawn = divided ? drawnUnits(d, coder, info, await d.store.listCodings({ sessionId: coder.sessionId })) : {};
  const assignment = { at: d.options.now(), ...drawn };
  await d.store.routeCoder(coder.sessionId, info.key, assignment);
  coder.assignments = { ...coder.assignments, [info.key]: assignment };
  await knowLoopUnits(d, coder, info);
  // Units drawn in earlier loops are known now
  return divided ? routeOf(d, coder, info)! : route;
}

/** The units of a loop the coder enters are theirs from the start: not new units (`noticeNewUnits`). */
async function knowLoopUnits(d: Deployed, coder: Coder, info: LoopInfo): Promise<void> {
  const expected = expectedUnits(d, coder, routeOf(d, coder, info)) ?? 0;
  if (coder.knownUnits === null || expected === 0) return;
  coder.knownUnits += expected;
  await d.store.setKnownUnits(coder.sessionId, coder.knownUnits);
}

/**
 * The coder's next `count` units in a loop, in order (a batch: the client
 * asks again before it runs out); none when they are done with it. Units
 * they haven't finished: asked again, the same ones come first. Divided
 * units are picked under a lock, counting every coder's codings and
 * leases, and leased to the coder (a lease they hold already is renewed).
 */
export async function nextUnits(d: Deployed, coder: Coder, loopName: string, count = 1): Promise<CoderUnitResponse[]> {
  assertOpen(d, coder);
  if (!d.spec.active) throw new HttpError(409, "This study is paused", "study_paused");
  const info = d.loops.get(loopName);
  if (!info) throw new HttpError(404, `No unit loop '${loopName}'`);
  const route = await enterLoop(d, coder, info);
  const request = { coder, info, route, count };
  const units = routeQueues(route).length > 0 ? await pickShared(d, request) : (await pick(d, d.store, [request]))[0]!;
  return Promise.all(
    units.map(async (unit) => {
      const [shown, answers] = await Promise.all([
        markServed(d, coder.sessionId, unit, route),
        d.store.unitAnswers(coder.sessionId, unit.id),
      ]);
      const drawn = await drawUnitConditions(d, coder, info, { id: unit.id, versionId: shown.versionId }, answers);
      return coderUnit(d, route, unit, shown.data, drawn);
    }),
  );
}

/**
 * Picks divided units under the study's lock on them (one lock: a turn
 * serves requests of every loop and queue). Requests that arrive while the
 * lock is busy are picked together in its next turn: one read of the
 * codings serves them all, which is what limits a busy study.
 */
function pickShared(d: Deployed, request: PickRequest): Promise<Unit[]> {
  return new Promise((resolve, reject) => {
    if (d.queueWaiting) {
      d.queueWaiting.push({ request, resolve, reject });
      return;
    }
    const queue: PickWaiter[] = [{ request, resolve, reject }];
    d.queueWaiting = queue;
    void (async () => {
      while (queue.length > 0) {
        const turn = takeTurn(queue);
        try {
          const picked = await d.store.locked("queue", (store) =>
            pick(
              d,
              store,
              turn.map((w) => w.request),
            ),
          );
          turn.forEach((w, i) => w.resolve(picked[i]!));
        } catch (e) {
          for (const w of turn) w.reject(e);
        }
      }
      d.queueWaiting = null;
    })();
  });
}

/**
 * What a turn reads: with divided units, the leases and the codings of
 * every loop the requests' queues count (with the coders' session values);
 * otherwise the coder's codings in the loop.
 */
async function turnState(d: Deployed, store: Store, requests: PickRequest[]): Promise<TurnState> {
  const queues = requests.flatMap((r) => routeQueues(r.route));
  const stops = await loadStops(d, store);
  if (queues.length === 0) {
    const { coder, info } = requests[0]!;
    return {
      rows: await store.listCodings({ loops: [info.key], sessionId: coder.sessionId }),
      leases: [],
      queueCodings: new Map(),
      stops,
    };
  }
  // Leases first: finishing a unit (not under this lock) adds the coding and
  // drops the lease, so a coding finished in between is still seen, as a coding.
  const leases = await store.listLeases({ sets: [...new Set(queues.map((q) => q.key))] });
  const loops = new Set([...requests.map((r) => r.info.key), ...queues.flatMap((q) => q.loops)]);
  const rows = await store.listCodings({ loops: [...loops], withSession: true });
  return { rows, leases, queueCodings: new Map(), stops };
}

/**
 * Picks each request's next units, in turn (and leases divided units);
 * skips units that no longer exist. A request sees the units picked for
 * the requests before it.
 */
async function pick(d: Deployed, store: Store, requests: PickRequest[]): Promise<Unit[][]> {
  const state = await turnState(d, store, requests);
  /** The units read so far, for all requests. */
  const units = new Map<number, Unit>();
  const newLeases: Lease[] = [];
  const result: Unit[][] = [];
  for (const request of requests) {
    const answered = new Set(state.stops ? await store.answeredUnits(request.coder.sessionId) : []);
    const routed = pools(d, request, state, answered);
    // Picks ids first, then reads them in one query: a unit deleted since the
    // spec was read is dropped from the pools and another one picked.
    const picked: Picked[] = [];
    for (;;) {
      const wanted = pickIds(d, request, routed, request.count - picked.length);
      if (wanted.length === 0) break;
      const unknown = wanted.map((w) => w.unitId).filter((id) => !units.has(id));
      if (unknown.length > 0) for (const [id, unit] of await getUnits(d, unknown, store)) units.set(id, unit);
      picked.push(...wanted.filter((w) => units.has(w.unitId)));
      if (dropMissingUnits(routed, wanted, units) === 0) break;
    }
    const held = leasePicked(d, request.info, request.coder, picked);
    newLeases.push(...held);
    state.leases.push(...held);
    result.push(picked.map((p) => units.get(p.unitId)!));
  }
  await store.putLeases(newLeases, new Date(d.options.now()));
  return result;
}

/** A picked unit, and the pool it came from. */
interface Picked {
  unitId: number;
  pool: UnitPool;
}

/** The coder's next `count` unit ids from a route's pools (fewer when they run out), taken from the pools. */
function pickIds(
  d: Deployed,
  { coder, info }: PickRequest,
  { mains, extras, codings }: Routed,
  count: number,
): Picked[] {
  const wanted: Picked[] = [];
  while (wanted.length < count) {
    const now = d.options.now();
    const next = pickNext(mains, extras, coder.sessionId, codings, {
      order: info.loop.order ?? "sequential",
      seed: d.spec.studyId * 1000,
      now,
    });
    if (!next) break;
    if (next.pool.rule) next.pool.take(coder.sessionId, next.unitId, now);
    // As if finished, for the rest of this turn: the next pick moves on (and counts it for
    // `maxUnits` and the overlap's place), and so do the next requests' picks.
    codings.record(coder.sessionId, next.unitId);
    if (next.pool.codings !== codings) next.pool.codings.record(coder.sessionId, next.unitId);
    wanted.push(next);
  }
  return wanted;
}

/** Takes the picked units that don't exist any more (not among `units`) out of the pools; returns how many. */
function dropMissingUnits({ mains, extras }: Routed, wanted: Picked[], units: Map<number, Unit>): number {
  const missing = wanted.filter((w) => !units.has(w.unitId));
  for (const { unitId } of missing) {
    for (const { pool } of [...mains, ...extras]) pool.removeUnit(unitId);
  }
  return missing.length;
}

/** The leases on the divided units picked (none for units handed out whole). */
function leasePicked(d: Deployed, info: LoopInfo, coder: Coder, picked: Picked[]): Lease[] {
  const now = d.options.now();
  return picked.flatMap(({ pool, unitId }) =>
    pool.rule
      ? [
          {
            loop: info.key,
            set: pool.set,
            sessionId: coder.sessionId,
            unitId,
            expires: new Date(now + pool.rule.leaseSeconds * 1000),
          },
        ]
      : [],
  );
}
