import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { formatSettings } from "@annotinder/contracts";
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
  {
    // Dividing units was a loop's setting (format 2): it is the study's now. Read from the designs before
    // they are upgraded: the latest design for the draft, the deployed one for the deployment
    name: "0003_distribution",
    after: 3,
    run: async (db) => {
      type Design = {
        study_id: number;
        deployed: boolean;
        latest: boolean;
        format_version: number;
        items: unknown[];
        session: unknown;
      };
      const designs = await rows<Design>(
        db,
        sql`SELECT * FROM (
              SELECT dv."study_id", dv."format_version", dv."items", dv."session",
                dv."id" IS NOT DISTINCT FROM d."design_version_id" AS deployed,
                dv."id" = (SELECT max("id") FROM "design_versions" l WHERE l."study_id" = dv."study_id") AS latest
              FROM "design_versions" dv LEFT JOIN "deployments" d ON d."study_id" = dv."study_id"
            ) v WHERE deployed OR latest`,
      );
      for (const design of designs) {
        const settings = formatSettings({ items: design.items, session: design.session }, design.format_version);
        if (!settings) continue;
        const value = JSON.stringify(settings.distribution);
        if (design.deployed)
          await db.execute(
            sql`UPDATE "deployments" SET "distribution" = ${value}::jsonb WHERE "study_id" = ${design.study_id}`,
          );
        if (design.latest)
          await db.execute(sql`UPDATE "studies" SET "distribution" = ${value}::jsonb WHERE "id" = ${design.study_id}`);
      }
    },
  },
  {
    // Coder sets had the coder's id as their name: they are named sets now, assigned to a coder (the
    // set takes the coder's name); the draft's and the deployed sets alike
    name: "0003_named_coder_sets",
    after: 3,
    run: async (db) => {
      const owned = await rows<{ study_id: number; coder: string; name: string }>(
        db,
        sql`SELECT DISTINCT s."study_id", c."coder", c."name" FROM "unit_sets" s
            JOIN "coders" c ON c."study_id" = s."study_id" AND c."coder" = s."name"
            WHERE s."grp" = 'coder_set' AND c."name" IS NOT NULL
            ORDER BY s."study_id", c."coder"`,
      );
      for (const { study_id, coder, name } of owned) {
        await db.execute(
          sql`UPDATE "unit_sets" SET "name" = ${name} WHERE "study_id" = ${study_id} AND "grp" = 'coder_set' AND "name" = ${coder}`,
        );
        await db.execute(
          sql`INSERT INTO "coder_set_owners" ("study_id", "set_name", "coder", "position") VALUES (${study_id}, ${name}, ${coder}, 0)`,
        );
      }
    },
  },
];
