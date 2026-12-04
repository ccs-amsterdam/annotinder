import { ilike, type Column, type SQL } from "drizzle-orm";

// Searching the long lists (`q` of a list's query, contracts paging.ts):
// text as written, whatever its case, anywhere in a column.

/** Text to find as it is written in a LIKE pattern: `%` and `_` match themselves. */
export const likeLiteral = (text: string) => text.replace(/[\\%_]/g, "\\$&");

/** `column` holds `text` somewhere, as written, whatever its case. */
export const holds = (column: Column | SQL, text: string) => ilike(column, `%${likeLiteral(text)}%`);

/** An id as people search for it: `12` or `#12`; else null. */
export function idIn(text: string): number | null {
  const digits = /^#?(\d{1,15})$/.exec(text)?.[1];
  return digits === undefined ? null : Number(digits);
}
