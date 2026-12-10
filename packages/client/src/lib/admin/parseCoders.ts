import { coderNameProblem, isEmail, type CodersCreate } from "@annotinder/contracts";

// The "Add coders" text (docs/client.md §7, "Coders"): one coder per line,
// an email address, optionally with a name (`anna@uni.nl, Anna Jansen`, in
// either order, with a comma, semicolon or tab between them), and an
// optional header line.

/** A line of the text as it was read: the coder it gives, or why it gives none. */
export interface ParsedCoder {
  /** The line's number in the text, from 1. */
  line: number;
  email: string;
  name: string | null;
  error: string | null;
}

/** A coder there already is: their address is taken. */
type Existing = { email?: string | null };

const cellsOf = (line: string) =>
  line
    .split(/[,;\t]/)
    .map((cell) => cell.trim())
    .filter((cell) => cell !== "");

/** Whether a first line names the columns instead of a coder: no address in it. */
const isHeader = (cells: string[]) => cells.length <= 2 && !cells.some(isEmail);

/** What a line says, before it is compared with the other lines: an address and a name, or what is wrong with it. */
function readLine(cells: string[]): Omit<ParsedCoder, "line"> {
  const email = cells.find(isEmail) ?? cells[0] ?? "";
  const name = cells.find((cell) => cell !== email) ?? null;
  const problem = (error: string) => ({ email, name, error });
  if (cells.length > 2) return problem("Too many values: an email address, and optionally a name");
  if (!isEmail(email)) return problem(`Not an email address: ${email}`);
  const nameProblem = name === null ? null : coderNameProblem(name);
  if (nameProblem) return problem(nameProblem);
  return { email, name, error: null };
}

/**
 * Reads the text: per line with something on it (a header line aside) the
 * coder, or an error: no address, a name that can't be one, or an address
 * that another line or one of the study's coders (`existing`) has, ignoring
 * case.
 */
export function parseCoders(text: string, existing: readonly Existing[]): ParsedCoder[] {
  const lines = text.split(/\r?\n/).map((raw, i) => ({ line: i + 1, cells: cellsOf(raw) }));
  const filled = lines.filter((l) => l.cells.length > 0);
  const rows = filled.length > 0 && isHeader(filled[0].cells) ? filled.slice(1) : filled;
  return checkCoders(rows, existing);
}

/** Addresses as they are (e.g. the ones a file's coder_set names that the study doesn't have), checked as `parseCoders` checks lines. */
export function parseCoderEmails(emails: readonly string[], existing: readonly Existing[]): ParsedCoder[] {
  return checkCoders(
    emails.map((email, i) => ({ line: i + 1, cells: [email] })),
    existing,
  );
}

/** Each row's coder, or what is wrong with it (also an address taken by an earlier row or an existing coder). */
function checkCoders(rows: readonly { line: number; cells: string[] }[], existing: readonly Existing[]): ParsedCoder[] {
  const seen = new Set(existing.flatMap((c) => (c.email ? [c.email.toLowerCase()] : [])));
  return rows.map(({ line, cells }) => {
    const read = readLine(cells);
    if (read.error !== null) return { line, ...read };
    const key = read.email.toLowerCase();
    const taken = seen.has(key);
    seen.add(key);
    return { line, ...read, error: taken ? "Another coder has this email address" : null };
  });
}

/** The request that makes the coders read, or null while a line has an error or there is none. */
export function codersToCreate(parsed: readonly ParsedCoder[]): CodersCreate | null {
  if (parsed.length === 0 || parsed.some((p) => p.error !== null)) return null;
  return { coders: parsed.map((p) => ({ email: p.email, ...(p.name === null ? {} : { name: p.name }) })) };
}
