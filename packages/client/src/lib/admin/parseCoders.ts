import { coderNameProblem, isEmail, nameOfEmail, uniqueName, type CodersCreate } from "@annotinder/contracts";

// The "Add coders" text (docs/client.md §7, "Coders"): one coder per line,
// `name` or `name<sep>email` with a comma, semicolon or tab between them, and
// an optional header line. With "these are email addresses", each line is an
// address: the coder's email address, and a shortened form of it
// (`k***@uni.nl`, a number where two collide) their name, which the
// researchers can change.

/** A line of the text as it was read: the coder it gives, or why it gives none. */
export interface ParsedCoder {
  /** The line's number in the text, from 1. */
  line: number;
  name: string;
  email: string | null;
  error: string | null;
}

/** A coder there already is: their name and address are taken. */
type Existing = { name?: string | null; email?: string | null };

const NAME_HEADERS = ["coder", "name", "coder name", "coder_name", "id"];
const EMAIL_HEADERS = ["email", "e-mail", "email address", "mail"];

const cellsOf = (line: string) => line.split(/[,;\t]/).map((cell) => cell.trim());

/** Whether a first line names the columns instead of a coder. */
function isHeader(cells: string[], emailsOnly: boolean): boolean {
  const [first, second] = cells.map((cell) => cell.toLowerCase());
  if (emailsOnly) return cells.length === 1 && [...NAME_HEADERS, ...EMAIL_HEADERS].includes(first);
  return NAME_HEADERS.includes(first) && (second === undefined || EMAIL_HEADERS.includes(second)) && cells.length <= 2;
}

/** What a line says, before it is compared with the other lines: a name and an address, or what is wrong with it. */
function readLine(cells: string[], emailsOnly: boolean): Omit<ParsedCoder, "line"> {
  const [first, second] = cells;
  const email = emailsOnly ? first : second || null;
  const name = first;
  const problem = (error: string) => ({ name, email, error });
  if (emailsOnly && cells.length > 1) return problem("One email address per line");
  if (cells.length > 2) return problem("Too many values: a name, or a name and an email address");
  if (email !== null && !isEmail(email)) return problem(`Not an email address: ${email}`);
  const nameProblem = emailsOnly ? null : coderNameProblem(name);
  if (nameProblem) return problem(nameProblem);
  return { name, email, error: null };
}

/** A set of the texts seen so far, ignoring case; `add` says whether a text was there already. */
function seenTexts(initial: (string | null | undefined)[]) {
  const seen = new Set(initial.flatMap((text) => (text ? [text.toLowerCase()] : [])));
  return (text: string) => {
    const before = seen.has(text.toLowerCase());
    seen.add(text.toLowerCase());
    return before;
  };
}

/**
 * Reads the text: per line with something on it (a header line aside) the
 * coder, or an error: a name that can't be one, an address that isn't one,
 * or a name or address that another line or one of the study's coders
 * (`existing`) has, ignoring case. `emailsOnly`: each line is an address.
 */
export function parseCoders(
  text: string,
  { emailsOnly, existing }: { emailsOnly: boolean; existing: readonly Existing[] },
): ParsedCoder[] {
  const lines = text.split(/\r?\n/).map((raw, i) => ({ line: i + 1, cells: cellsOf(raw), blank: raw.trim() === "" }));
  const filled = lines.filter((l) => !l.blank);
  const rows = filled.length > 0 && isHeader(filled[0].cells, emailsOnly) ? filled.slice(1) : filled;
  return checkCoders(rows, { emailsOnly, existing });
}

/**
 * Names as they are (e.g. the values a file's coder_set names that the
 * study doesn't have), checked as `parseCoders` checks lines: one each, no
 * header, no separators. `emailsOnly`: they are email addresses.
 */
export function parseCoderNames(
  names: readonly string[],
  options: { emailsOnly: boolean; existing: readonly Existing[] },
): ParsedCoder[] {
  return checkCoders(
    names.map((name, i) => ({ line: i + 1, cells: [name] })),
    options,
  );
}

/**
 * Each row's coder, or what is wrong with it (also a name or address taken
 * by an earlier row or an existing coder). Where the lines are addresses,
 * the names are their shortened forms, numbered where they collide.
 */
function checkCoders(
  rows: readonly { line: number; cells: string[] }[],
  { emailsOnly, existing }: { emailsOnly: boolean; existing: readonly Existing[] },
): ParsedCoder[] {
  const nameSeen = seenTexts(existing.map((c) => c.name));
  const emailSeen = seenTexts(existing.map((c) => c.email));
  const names = new Set(existing.flatMap((c) => (c.name ? [c.name.toLowerCase()] : [])));
  return rows.map(({ line, cells }) => {
    const read = readLine(cells, emailsOnly);
    if (read.error !== null) return { line, ...read };
    if (emailsOnly) {
      const error = emailSeen(read.email!) ? "Another coder has this email address" : null;
      return { line, ...read, name: error ? read.name : uniqueName(nameOfEmail(read.email!), names), error };
    }
    // Both are noted before either is refused, so a later line sees them as taken
    const nameTaken = nameSeen(read.name);
    const emailTaken = read.email !== null && emailSeen(read.email);
    const error = nameTaken
      ? "There is a coder with this name already"
      : emailTaken
        ? "Another coder has this email address"
        : null;
    return { line, ...read, error };
  });
}

/** The request that makes the coders read, or null while a line has an error or there is none. */
export function codersToCreate(parsed: readonly ParsedCoder[]): CodersCreate | null {
  if (parsed.length === 0 || parsed.some((p) => p.error !== null)) return null;
  return { coders: parsed.map((p) => ({ name: p.name, ...(p.email === null ? {} : { email: p.email }) })) };
}
