import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { rows, type Db } from "./index.js";

// Data steps (db/upgrade.ts): conversions of stored data that SQL says
// badly, in TypeScript, each applied once (by name, recorded in
// `data_steps`). A step belongs to a SQL migration (`after`: its index in
// migrations/meta/_journal.json) and runs on the schema as of that
// migration's release. Steps are added at the end, never edited once
// released; old ones can go once no database or export of theirs matters.

export interface DataStep {
  /** Unique, never reused. */
  name: string;
  /** The migration index it follows. */
  after: number;
  run(db: Db): Promise<void>;
}

export const DATA_STEPS: readonly DataStep[] = [
  {
    // The Numpad shortcut style became an answer layout: Numbers is the style
    name: "0003_numpad_style",
    after: 3,
    run: async (db) => {
      await db.execute(
        sql`UPDATE "users" SET "settings" = jsonb_set("settings", '{keyMapping}', '"numbers"') WHERE "settings"->>'keyMapping' = 'numpad'`,
      );
    },
  },
  {
    // A study has one link: links per coder were retired, so a deployed study without an active link gets one
    name: "0003_one_link",
    after: 3,
    run: async (db) => {
      const studies = await rows<{ study_id: number }>(
        db,
        sql`SELECT "study_id" FROM "deployments" d WHERE NOT EXISTS (SELECT 1 FROM "links" l WHERE l."study_id" = d."study_id" AND l."retired_at" IS NULL)`,
      );
      for (const { study_id } of studies)
        await db.execute(
          sql`INSERT INTO "links" ("study_id", "label", "secret") VALUES (${study_id}, 'Open link', ${randomBytes(16).toString("hex")})`,
        );
    },
  },
];
