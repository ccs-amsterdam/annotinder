import { CODER_SET, own, setKey } from "@annotinder/contracts";
import { HttpError } from "../shared/http.js";
import type { Coder } from "./types.js";
import { type Deployed } from "./deployed.js";

// "Code another set": expert coders get the next coder set nobody has
// (docs/plans/coders-and-distribution.md §4.6, shared/setHandout.ts).

/** The expert coder's id, when the study gives them another coder set on request; else null. */
export function anotherSetFor(d: Deployed, coder: Coder): string | null {
  const id = own(coder.session, "coder");
  const { spec } = d;
  if (!spec.coderSignup.moreSets || spec.distribution.mode !== "own" || !spec.liveUnits) return null;
  return coder.email !== null && id !== undefined ? id : null;
}

/** Whether a coder set is left for the coder to code next (one nobody has, with units). */
export function moreSetsLeft(d: Deployed, coder: Coder): boolean {
  if (anotherSetFor(d, coder) === null) return false;
  const owned = new Set(Object.values(d.spec.coderSets).flat());
  const prefix = setKey(CODER_SET, "");
  return [...d.sets].some(
    ([key, units]) => key.startsWith(prefix) && units.length > 0 && !owned.has(key.slice(prefix.length)),
  );
}

/** No other set for the coder (409 `no_set_left`). */
export const noSetLeft = () => new HttpError(409, "No coder set is left", "no_set_left");
