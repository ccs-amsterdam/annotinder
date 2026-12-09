import { pgTable, text } from "drizzle-orm/pg-core";
import { timestamptz } from "./columns.js";

/**
 * The data steps applied to this database (db/dataSteps.ts): conversions in
 * TypeScript that run after the SQL migrations, each once, by name.
 */
export const dataSteps = pgTable("data_steps", {
  name: text().primaryKey(),
  applied: timestamptz().notNull().defaultNow(),
});
