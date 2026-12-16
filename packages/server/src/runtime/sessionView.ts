import {
  ALL_UNITS_SET,
  coderAccess,
  DEFAULT_BLOCK_MESSAGE,
  signsIn,
  type SessionResponse,
} from "@annotinder/contracts";
import type { Coder } from "./types.js";
import { plainValues, type Deployed } from "./deployed.js";
import { expectedUnits, reachedUnits, routeOf, routeQueues, routeUnits, testUnits, type Route } from "./shares.js";
import { loadStops } from "./stops.js";
import { checkEnd, closed, deadline, endValues, pastDeadline, reopen } from "./sessionEnd.js";

// The session as the client loads it.

/** The session for the client. */
export async function sessionResponse(d: Deployed, coder: Coder): Promise<SessionResponse> {
  // Only a coder who signs in has an address
  const login = signsIn(coder.joinedBy) ? coder.email : null;
  const newUnits = await noticeNewUnits(d, coder);
  const values = await d.store.coderValues(coder.sessionId);
  const [endScreen, codings] = await Promise.all([
    endValues(d, coder, values),
    d.store.listCodings({ sessionId: coder.sessionId }),
  ]);
  const live = new Set(d.sets.get(ALL_UNITS_SET) ?? []);
  const stopped = await stoppedUnits(d, coder);
  const access = coderAccess({
    ...coder,
    canReopen: reopen(d, coder) !== null,
    paused: !d.spec.active,
    pastDeadline: pastDeadline(d, coder),
    completedOnce: coder.firstCompleted !== null,
  });
  return {
    sessionId: coder.sessionId,
    // Only what coding needs (contracts toCoderItems): not how units are handed out
    codebook: d.coderCodebook,
    version: d.spec.version,
    progress: [...d.loops.values()].map((info) => {
      const route = routeOf(d, coder, info);
      const units = routeUnits(route);
      // Units the coder coded here stay theirs, also once moved to another coder (not once deleted)
      const done = codings.filter((c) => c.loop === info.key && (units.has(c.unitId) || live.has(c.unitId)));
      const expected = expectedUnits(d, coder, route);
      const elsewhere = done.filter((c) => !units.has(c.unitId)).length;
      return {
        loop: info.key,
        doneUnitIds: done.map((c) => c.unitId),
        totalUnits: expected === null ? null : expected + elsewhere,
        openUnits: openUnits(route, units, done, (unitId) => stopped(info.key, unitId)),
      };
    }),
    // A closed session: only what its end screen shows.
    variables: closed(d, coder) ? (endScreen?.variables ?? {}) : plainValues(values),
    frozen: closed(d, coder) ? [] : Object.keys(values).filter((name) => values[name].frozen),
    ended: coder.ended,
    endValues: endScreen,
    checkEnd: coder.ended?.check ? checkEnd(d, coder.ended.check) : null,
    reopen: reopen(d, coder),
    deadline: deadline(d, coder),
    access,
    contactEmail: d.spec.contactEmail,
    blockMessage: coder.blocked ? (coder.blockMessage ?? DEFAULT_BLOCK_MESSAGE) : null,
    deletionRequest: coder.deletionRequest,
    // Who the coder is, for their own session: read from the coder, not stored with the session
    session: { ...coder.session, ...(await d.store.sessionIdentity({ ...coder, email: login })) },
    login,
    newUnits,
  };
}

/**
 * The units of a route the coder hasn't finished, when they don't depend on
 * other coders (no queues); not those a stop keeps from them (`stopped`),
 * which count again once they return. Test units never stop.
 */
function openUnits(
  route: Route | null,
  units: Set<number>,
  done: { unitId: number }[],
  stopped: (unitId: number) => boolean,
): number | null {
  if (!route || route.share.pending || routeQueues(route).length > 0) return null;
  const finished = new Set(done.map((c) => c.unitId));
  const test = new Set(testUnits(route).flatMap((s) => s.units));
  return [...units].filter((id) => !finished.has(id) && (test.has(id) || !stopped(id))).length;
}

/** Whether a stop keeps a unit of a loop from the coder (runtime/stops.ts): they have no answers to it, or a stop for me skips it. */
async function stoppedUnits(d: Deployed, coder: Coder): Promise<(loop: string, unitId: number) => boolean> {
  const stops = await loadStops(d);
  if (!stops) return () => false;
  const answered = new Set(await d.store.answeredUnits(coder.sessionId));
  return (loop, unitId) =>
    stops.skippedFor(loop, unitId, coder.sessionId) ||
    (!answered.has(unitId) && stops.stoppedIn(loop, unitId, coder.session) !== null);
}

/**
 * Units the coder got since they last loaded the session (the researcher
 * added units or moved units to them): counted in the loops they reached,
 * where their number doesn't depend on other coders. A finished session
 * that can still be reopened is opened again, so they code them. Told
 * once, with the deployment's message.
 */
async function noticeNewUnits(d: Deployed, coder: Coder): Promise<SessionResponse["newUnits"]> {
  const total = reachedUnits(d, coder);
  if (total === coder.knownUnits) return null;
  const count = coder.knownUnits === null ? 0 : total - coder.knownUnits;
  coder.knownUnits = total;
  await d.store.setKnownUnits(coder.sessionId, total);
  if (count <= 0) return null;
  if (coder.ended) {
    // Too late to go back: nothing to tell
    if (!reopen(d, coder)) return null;
    coder.ended = null;
    await d.store.setEnded(coder.sessionId, null);
  }
  const message = d.spec.newUnitsMessage;
  return message ? { count, message: message.replaceAll("{n}", String(count)) } : null;
}
