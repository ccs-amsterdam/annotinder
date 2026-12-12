import { Hono, type Context } from "hono";
import { PinWriteSchema, type SecurityEvent } from "@annotinder/contracts";
import type { Server, Env } from "../context.js";
import { checkSensitive, freshUntil, requireResearcher, webOnly } from "./auth.js";
import { HttpError } from "../shared/http.js";
import { parseJson } from "../shared/request.js";
import { declinePin, removePin, setPin, tryPin } from "../shared/pin.js";
import { recordPinStepUp } from "../shared/sessions.js";
import { securityLog } from "../shared/securityLog.js";
import { recordedAddress } from "../shared/clientAddress.js";

/**
 * The user's PIN (docs/security.md "Step-up"; shared/pin.ts): setting,
 * changing and removing it (sensitive actions themselves), and confirming
 * it's them with it in a web session. Never with a key.
 */
export function pin(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();
  const signedIn = requireResearcher(server);

  /** Records a security event of the user, with the request's client address. */
  const log = (c: Context<Env>, event: SecurityEvent, details: Record<string, unknown> = {}) =>
    securityLog(db, c.get("researcher").userId, event, details, recordedAddress(c, server.trustProxy));

  // Setting or changing it is sensitive: a recent login, or (to change it) the current PIN
  app.put("/me/pin", signedIn, webOnly, async (c) => {
    const body = await parseJson(c, PinWriteSchema);
    await checkSensitive(server, c.get("researcher"));
    await setPin(db, c.get("researcher").userId, body.pin);
    await log(c, "pin_set");
    return c.body(null, 204);
  });

  app.delete("/me/pin", signedIn, webOnly, async (c) => {
    await checkSensitive(server, c.get("researcher"));
    await removePin(db, c.get("researcher").userId);
    await log(c, "pin_removed");
    return c.body(null, 204);
  });

  app.post("/me/pin/decline", signedIn, webOnly, async (c) => {
    await declinePin(db, c.get("researcher").userId);
    return c.body(null, 204);
  });

  // Within a web session only: a PIN is never a login
  app.post("/me/pin/confirm", signedIn, webOnly, async (c) => {
    const researcher = c.get("researcher");
    const body = await parseJson(c, PinWriteSchema);
    if (researcher.sessionId === undefined) throw new HttpError(400, "The PIN works only in a login session");
    const tried = await tryPin(db, researcher.userId, body.pin);
    if (tried.result === "none") throw new HttpError(409, "You have no PIN: sign in again instead", "no_pin");
    if (tried.result === "locked") throw pinLocked();
    if (tried.result === "wrong") {
      await log(c, "pin_failed", { triesLeft: tried.triesLeft });
      if (tried.triesLeft === 0) throw pinLocked();
      throw new HttpError(403, "That PIN isn't right", "pin_wrong", undefined, { triesLeft: tried.triesLeft });
    }
    const at = new Date();
    await recordPinStepUp(db, researcher.sessionId, at);
    await log(c, "pin_used");
    return c.json({ until: freshUntil(server, { ...researcher, pinAt: at }) });
  });

  return app;
}

const pinLocked = () =>
  new HttpError(
    403,
    "Your PIN stopped working after too many wrong tries. Sign in again: then it works again, or set a new one",
    "pin_locked",
  );
