import type { CoderResponse } from "@annotinder/contracts";
import { parseCoders, type ParsedCoder } from "./parseCoders";

// The coders of the "A set per coder" form: email addresses, one per line,
// optionally with a name. An address the study has is that coder; a new
// one is a coder made when the form is saved.

/** A line of the form's coders: the study's coder with that address, or null for a new coder. */
export interface CoderLine extends ParsedCoder {
  coder: string | null;
}

/** The text the form starts with: the addresses of the coders who sign in. */
export const coderEmailsText = (coders: readonly CoderResponse[]): string =>
  coders.flatMap((c) => (c.email ? [c.email] : [])).join("\n");

/** The lines, each with the study's coder that has its address. */
export function readCoderLines(text: string, coders: readonly CoderResponse[]): CoderLine[] {
  const byEmail = new Map(coders.flatMap((c) => (c.email ? [[c.email.toLowerCase(), c.coder] as const] : [])));
  return parseCoders(text, []).map((line) => ({ ...line, coder: byEmail.get(line.email.toLowerCase()) ?? null }));
}

/** The key a line's coder has in a plan: their id, or the address of a coder still to be made. */
export const coderKey = (line: CoderLine): string => line.coder ?? `new:${line.email.toLowerCase()}`;

/** A plan's keys as coder ids, once the new coders (`made`) exist. */
export function keysToIds(made: readonly CoderResponse[]): (key: string) => string {
  const ids = new Map<string, string>(
    made.flatMap((c) => (c.email ? [[`new:${c.email.toLowerCase()}`, c.coder]] : [])),
  );
  return (key) => ids.get(key) ?? key;
}
