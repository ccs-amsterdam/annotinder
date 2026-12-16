import type { AssignmentRow } from "@annotinder/contracts";
import { parseCsv } from "./csv";

// "Import assignments" (the Coders page, a team that assigns its units): a
// CSV file with the columns `id` (the unit), `email` (its coder) and
// optionally `order` (the unit's place in the coder's units).

/** The file's rows, or what is wrong with it. */
export function assignmentRows(text: string): { rows: AssignmentRow[] } | { error: string } {
  const { headers, rows } = parseCsv(text);
  const column = (name: string) => headers.findIndex((h) => h.trim().toLowerCase() === name);
  const [id, email, order] = [column("id"), column("email"), column("order")];
  if (id < 0 || email < 0) return { error: "The file needs the columns id and email (and optionally order)." };
  const read: AssignmentRow[] = [];
  for (const [i, cells] of rows.entries()) {
    const line = i + 2;
    const [unit, address, place] = [cells[id]?.trim() ?? "", cells[email]?.trim() ?? "", cells[order]?.trim() ?? ""];
    if (unit === "" && address === "") continue;
    if (unit === "" || address === "") return { error: `Line ${line}: an id and an email address` };
    const n = Number(place);
    if (place !== "" && (!Number.isInteger(n) || n < 1))
      return { error: `Line ${line}: order is a whole number from 1` };
    read.push(place === "" ? { id: unit, email: address } : { id: unit, email: address, order: n });
  }
  return read.length > 0 ? { rows: read } : { error: "The file has no rows." };
}
