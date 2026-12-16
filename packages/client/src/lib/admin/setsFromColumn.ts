import { CODER_SET, ROLE_COLUMNS, isRoleColumn, listedCoders, type SetGroupResponse } from "@annotinder/contracts";
import { ResearcherApiError } from "../api/httpResearcherApi";

// Making a set column from a unit field (the Units page): each value of
// the field a set (contracts `setsFromColumn`); the field stays as it is.

/** The set columns a field can be made into: those with a role and, in a crowd, its group sets. */
export function setColumnChoices(groups: readonly SetGroupResponse[], crowd: boolean): string[] {
  const groupSets = crowd ? groups.map((g) => g.name).filter((name) => !isRoleColumn(name)) : [];
  return [...ROLE_COLUMNS, ...groupSets];
}

/** The set column a field is made into first: the one it is named like, else a part set. */
export const firstChoice = (field: string, choices: readonly string[]): string =>
  choices.includes(field) ? field : "part_set";

/** The coders a refused coder set names that the study doesn't have (`unknown_coders`); empty for another error. */
export function unknownCodersOf(error: unknown): string[] {
  if (!(error instanceof ResearcherApiError) || error.code !== "unknown_coders") return [];
  const coders = (error.body as { coders?: unknown }).coders;
  return Array.isArray(coders) ? coders.filter((c): c is string => typeof c === "string") : [];
}

/** What to tell the researcher about coders a column names that the study doesn't have. */
export function unknownCodersText(unknown: readonly string[]): string {
  return `The ${CODER_SET} column names ${unknown.length === 1 ? "an email address" : "email addresses"} without a coder in this study: ${listedCoders(unknown)}. Add ${unknown.length === 1 ? "this coder" : "these coders"} first, or change the column.`;
}
