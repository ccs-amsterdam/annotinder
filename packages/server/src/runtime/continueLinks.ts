import { randomBytes } from "node:crypto";
import { signsIn, type ContinueLink, type JoinedBy, type SessionDevice } from "@annotinder/contracts";
import { HttpError } from "../shared/http.js";
import type { DeviceDetails } from "../shared/devices.js";
import type { Coder } from "./types.js";
import { type Deployed } from "./deployed.js";

// The continue link and devices of a coder who joined by the link
// (docs/coder-identity.md §4): one link per session, usable more than once. It has no expiry of its own: whether
// the session can still be opened is decided as for any device.

/** Continue links and devices aren't for a coder who signs in: they sign in on the other device (403 `continue_not_allowed`). */
export function noSignIn(joinedBy: JoinedBy): void {
  if (signsIn(joinedBy))
    throw new HttpError(403, "Sign in on the other device to continue there", "continue_not_allowed");
}

/** The session's continue link, made the first time it is asked for. */
export async function continueLink(d: Deployed, coder: Coder): Promise<ContinueLink> {
  return { token: await d.store.continueKey(coder.sessionId, newContinueKey()) };
}

/** A new continue link for the session: the old one stops working. */
export async function newContinueLink(d: Deployed, coder: Coder): Promise<ContinueLink> {
  const token = newContinueKey();
  await d.store.replaceContinueKey(coder.sessionId, token);
  return { token };
}

/**
 * Redeems a continue link: the device joins the session, with its keys for
 * it (`keys`, from the coder's participant id: coder.ts).
 */
export async function redeemContinueLink(
  d: Deployed,
  token: string,
  keys: (participantId: string | null) => Promise<string[]>,
  device: DeviceDetails,
): Promise<void> {
  const found = await d.store.continuedSession(token);
  if (!found) throw new HttpError(404, "This link doesn't work (any more)", "continue_invalid");
  noSignIn(found.joinedBy);
  await d.store.addDevice(found.sessionId, await keys(found.participantId), device);
}

/** The session's devices; `current`: the one the request came from (its row, `currentRow`). */
export async function sessionDevices(d: Deployed, coder: Coder, currentRow: number | null): Promise<SessionDevice[]> {
  return d.store.listDevices(coder.sessionId, currentRow);
}

/** Removes another device from the session: its keys no longer find it. */
export async function removeDevice(
  d: Deployed,
  coder: Coder,
  deviceId: number,
  currentRow: number | null,
): Promise<void> {
  const device = (await sessionDevices(d, coder, currentRow)).find((found) => found.id === deviceId);
  if (!device) throw new HttpError(404, "This device isn't one of this session's");
  if (device.current) throw new HttpError(400, "You can't remove the device you're on", "device_current");
  await d.store.removeDevice(coder.sessionId, deviceId);
}

/** A continue key: 24 random bytes, base64url. */
const newContinueKey = () => randomBytes(24).toString("base64url");
