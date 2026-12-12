import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { and, eq, isNotNull, lt, sql } from "drizzle-orm";
import { PIN_TRIES } from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { users } from "../db/schema/index.js";

// The PIN (docs/security.md "Step-up"): a researcher's own number to confirm
// it's them for sensitive actions, instead of signing in again. Only within
// a web session (researcher/pin.ts), never a login, never for keys. Stored
// as an scrypt hash; `PIN_TRIES` wrong ones in a row and it stops working
// until a sign-in that authenticated again (researcher/login.ts).

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;
const KEY_LENGTH = 32;

/** The PIN's hash to store: `scrypt$<salt>$<hash>`, base64url, with Node's default cost (N 16384, r 8, p 1). */
export async function hashPin(pin: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scryptAsync(pin, salt, KEY_LENGTH);
  return `scrypt$${salt.toString("base64url")}$${hash.toString("base64url")}`;
}

/** Whether a PIN is the one of a stored hash, in a time that doesn't tell how much of it matches. */
export async function pinMatches(pin: string, stored: string): Promise<boolean> {
  const [kind, salt, hash] = stored.split("$");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const actual = await scryptAsync(pin, Buffer.from(salt, "base64url"), expected.length);
  return timingSafeEqual(actual, expected);
}

/** A user's PIN as `GET /me` shows it (contracts `MeResponse` `stepUp.pin`). */
export async function pinState(db: Db, userId: number): Promise<{ set: boolean; locked: boolean; declined: boolean }> {
  const [row] = await db
    .select({ hash: users.pinHash, failures: users.pinFailures, declinedAt: users.pinDeclinedAt })
    .from(users)
    .where(eq(users.id, userId));
  return { set: !!row?.hash, locked: (row?.failures ?? 0) >= PIN_TRIES, declined: !!row?.declinedAt };
}

/** Sets or changes a user's PIN; its tries start again. */
export async function setPin(db: Db, userId: number, pin: string): Promise<void> {
  await db
    .update(users)
    .set({ pinHash: await hashPin(pin), pinFailures: 0 })
    .where(eq(users.id, userId));
}

/** Removes a user's PIN. */
export async function removePin(db: Db, userId: number): Promise<void> {
  await db.update(users).set({ pinHash: null, pinFailures: 0 }).where(eq(users.id, userId));
}

/** The user chose not to set a PIN when asked. */
export async function declinePin(db: Db, userId: number): Promise<void> {
  await db
    .update(users)
    .set({ pinDeclinedAt: sql`now()` })
    .where(eq(users.id, userId));
}

/** A sign-in that authenticated again: the PIN works again, with all its tries. */
export async function resetPinTries(db: Db, userId: number): Promise<void> {
  await db
    .update(users)
    .set({ pinFailures: 0 })
    .where(and(eq(users.id, userId), isNotNull(users.pinHash)));
}

export type PinTry = { result: "right" } | { result: "wrong"; triesLeft: number } | { result: "locked" | "none" };

/**
 * Checks a PIN. A try is counted before the PIN is checked, in one update,
 * so tries at the same time can't get past `PIN_TRIES`; the right PIN
 * starts the count again.
 */
export async function tryPin(db: Db, userId: number, pin: string): Promise<PinTry> {
  const [counted] = await db
    .update(users)
    .set({ pinFailures: sql`${users.pinFailures} + 1` })
    .where(and(eq(users.id, userId), isNotNull(users.pinHash), lt(users.pinFailures, PIN_TRIES)))
    .returning({ hash: users.pinHash, failures: users.pinFailures });
  if (!counted) return { result: (await pinState(db, userId)).set ? "locked" : "none" };
  if (!(await pinMatches(pin, counted.hash!))) return { result: "wrong", triesLeft: PIN_TRIES - counted.failures };
  await db.update(users).set({ pinFailures: 0 }).where(eq(users.id, userId));
  return { result: "right" };
}
