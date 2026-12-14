import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { forEachItem, formatSettings, type Distribution, type Join } from "@annotinder/contracts";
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
    // How coders join and dividing units were the design's (format 2): they are the study's now. Read from the
    // designs before they are upgraded: the latest design for the draft, the deployed one for the deployment
    name: "0003_study_settings",
    after: 3,
    run: async (db) => {
      // The deployed design last: its way of joining wins
      const designs = (await settingDesigns(db)).sort((a, b) => Number(a.deployed) - Number(b.deployed));
      for (const design of designs) {
        const settings = formatSettings({ items: design.items, session: design.session }, design.format_version);
        if (settings?.join) await applyJoin(db, design, settings.join);
        if (settings?.distribution) await applyDistribution(db, design, settings.distribution);
      }
    },
  },
  {
    // An experiment whose condition came from a URL parameter (format 3: `draw: url_param`): its coders'
    // conditions were set by the link, not drawn
    name: "0004_link_conditions",
    after: 4,
    run: async (db) => {
      const designs = await rows<{ study_id: number; items: unknown[] }>(
        db,
        sql`SELECT dv."study_id", dv."items" FROM "design_versions" dv
            JOIN "deployments" d ON d."design_version_id" = dv."id" WHERE dv."format_version" < 4`,
      );
      for (const { study_id, items } of designs)
        for (const name of linkExperiments(items))
          await db.execute(
            sql`UPDATE "coder_sessions" SET "condition_sources" = "condition_sources" || jsonb_build_object(${name}::text, 'link')
                WHERE "study_id" = ${study_id} AND "condition_sources" ? ${name}::text`,
          );
    },
  },
  {
    // Random groups that selected units (format 5) had all of condition_set's values as groups, the listed ones
    // giving weights: every value is listed now, from the units (the deployed ones for a deployed design), for the
    // format upgrade to link
    name: "0005_condition_groups",
    after: 5,
    run: async (db) => {
      const designs = await rows<{ id: number; study_id: number; items: unknown[]; deployed: boolean }>(
        db,
        sql`SELECT dv."id", dv."study_id", dv."items",
              EXISTS (SELECT 1 FROM "deployments" d WHERE d."design_version_id" = dv."id") AS deployed
            FROM "design_versions" dv WHERE dv."format_version" < 6`,
      );
      for (const design of designs) {
        if (!selectsUnits(design.items)) continue;
        const sets = await rows<{ name: string }>(
          db,
          sql`SELECT "name" FROM "unit_sets" WHERE "study_id" = ${design.study_id} AND "live" = ${design.deployed}
              AND "grp" = 'condition_set' ORDER BY "name"`,
        );
        const items = withConditionGroups(
          design.items,
          sets.map((s) => s.name),
        );
        await db.execute(
          sql`UPDATE "design_versions" SET "items" = ${JSON.stringify(items)}::jsonb WHERE "id" = ${design.id}`,
        );
      }
    },
  },
  {
    // How coders get units is one way or Mixed: a link has its study's deployed way; a deployed study whose
    // coders have different ways is Mixed, with the deployed numbers for divided units, and a link for each way a
    // new coder can get by a link. A draft distribution asks nothing about the coders who are in: answers to that go
    name: "0006_mixed_distribution",
    after: 6,
    run: async (db) => {
      await db.execute(
        sql`UPDATE "studies" SET "coder_choices" = ("coder_choices" - 'distribution') #- '{blockMessages,distribution}'
            WHERE "coder_choices" ? 'distribution' OR "coder_choices"->'blockMessages' ? 'distribution'`,
      );
      await db.execute(
        sql`UPDATE "links" l SET "distribution" = d."distribution"->>'mode' FROM "deployments" d
            WHERE d."study_id" = l."study_id" AND d."distribution"->>'mode' <> 'mixed'`,
      );
      const mixed = await rows<{
        study_id: number;
        divide: unknown;
        draft: { mode?: string; divide?: unknown } | null;
      }>(
        db,
        sql`SELECT d."study_id", d."divide", s."distribution" AS draft FROM "deployments" d JOIN "studies" s ON s."id" = d."study_id"
            WHERE d."distribution"->>'mode' <> 'mixed' AND EXISTS (SELECT 1 FROM "coders" c WHERE c."study_id" = d."study_id" AND c."blocked_at" IS NULL
              AND c."distribution" <> d."distribution"->>'mode')`,
      );
      for (const { study_id, divide, draft } of mixed) {
        const deployed = JSON.stringify({ mode: "mixed", ...(divide ? { divide } : {}) });
        const draftDivide = draft?.mode === "divided" ? draft.divide : divide;
        const drafted = JSON.stringify({ mode: "mixed", ...(draftDivide ? { divide: draftDivide } : {}) });
        await db.execute(
          sql`UPDATE "deployments" SET "distribution" = ${deployed}::jsonb WHERE "study_id" = ${study_id}`,
        );
        await db.execute(sql`UPDATE "studies" SET "distribution" = ${drafted}::jsonb WHERE "id" = ${study_id}`);
        for (const way of divide ? ["all", "divided"] : ["all"])
          await db.execute(
            sql`INSERT INTO "links" ("study_id", "label", "secret", "distribution")
                SELECT ${study_id}, 'Open link', ${randomBytes(16).toString("hex")}, ${way}
                WHERE NOT EXISTS (SELECT 1 FROM "links" WHERE "study_id" = ${study_id} AND "retired_at" IS NULL AND "distribution" = ${way})`,
          );
      }
    },
  },
  {
    // The order units that still need coders go out in (`priority`) is no setting: units go out from a window of
    // `batchSize` units, all of them without one. Random had no batch size; batches keep theirs
    name: "0006_divide_without_priority",
    after: 6,
    run: async (db) => {
      for (const [table, column, path] of DIVIDE_COLUMNS) {
        const divide = sql.raw(`("${column}"${path})`);
        await db.execute(
          sql`UPDATE ${sql.raw(`"${table}"`)} SET ${sql.raw(`"${column}"`)} = ${withoutPriority(column, path)}
              WHERE ${divide} ? 'priority'`,
        );
      }
    },
  },
];

/** A design a study's settings are read from: its latest (the draft's) or its deployed one. */
interface SettingDesign {
  study_id: number;
  deployed: boolean;
  latest: boolean;
  format_version: number;
  items: unknown[];
  session: unknown;
}

function settingDesigns(db: Db): Promise<SettingDesign[]> {
  return rows<SettingDesign>(
    db,
    sql`SELECT * FROM (
          SELECT dv."study_id", dv."format_version", dv."items", dv."session",
            dv."id" IS NOT DISTINCT FROM d."design_version_id" AS deployed,
            dv."id" = (SELECT max("id") FROM "design_versions" l WHERE l."study_id" = dv."study_id") AS latest
          FROM "design_versions" dv LEFT JOIN "deployments" d ON d."study_id" = dv."study_id"
        ) v WHERE deployed OR latest`,
  );
}

/**
 * A design's way of joining as the study's: where the study has none yet,
 * or for a link, where the study joins by a link too (the design has the
 * link's participant id and most coders).
 */
async function applyJoin(db: Db, design: SettingDesign, join: Join): Promise<void> {
  const value = JSON.stringify(join);
  const link = join.signIn ? sql`false` : sql`"join"->>'signIn' = 'false'`;
  const merged = sql`CASE WHEN "join" IS NULL OR ${link} THEN ${value}::jsonb ELSE "join" END`;
  await db.execute(sql`UPDATE "studies" SET "join" = ${merged} WHERE "id" = ${design.study_id}`);
  if (design.deployed)
    await db.execute(sql`UPDATE "deployments" SET "join" = ${merged} WHERE "study_id" = ${design.study_id}`);
}

/** A design's distribution as the study's: the deployed design's as deployed (its coders get units that way), the latest as the draft. */
async function applyDistribution(db: Db, design: SettingDesign, distribution: Distribution): Promise<void> {
  const value = JSON.stringify(distribution);
  const divide = distribution.mode === "divided" ? JSON.stringify(distribution.divide) : null;
  const study = design.study_id;
  if (design.deployed) {
    await db.execute(
      sql`UPDATE "deployments" SET "distribution" = ${value}::jsonb, "divide" = ${divide}::jsonb WHERE "study_id" = ${study}`,
    );
    await db.execute(sql`UPDATE "coders" SET "distribution" = ${distribution.mode} WHERE "study_id" = ${study}`);
  }
  if (!design.latest) return;
  await db.execute(sql`UPDATE "studies" SET "distribution" = ${value}::jsonb WHERE "id" = ${study}`);
  await db.execute(
    sql`UPDATE "coders" SET "distribution" = ${distribution.mode}
        WHERE "study_id" = ${study} AND NOT EXISTS (SELECT 1 FROM "deployments" d WHERE d."study_id" = ${study})`,
  );
}

/** The experiments of a format 3 design whose condition came from a URL parameter, by name. */
function linkExperiments(items: unknown[]): string[] {
  const names: string[] = [];
  forEachItem<{ type?: unknown; name?: unknown; variable?: { draw?: unknown } }>(items, (item) => {
    if (item.type === "experiment" && item.variable?.draw === "url_param" && typeof item.name === "string")
      names.push(item.name);
  });
  return names;
}

/** A format 5 item that may be Random groups selecting units. */
type Format5Item = { type?: unknown; variable?: { selectsUnits?: unknown; options?: unknown } };

const selectsUnitsItem = (item: Format5Item) => item.type === "experiment" && item.variable?.selectsUnits === true;

/** Whether format 5 items have Random groups that select units. */
function selectsUnits(items: unknown[]): boolean {
  let found = false;
  forEachItem<Format5Item>(items, (item) => {
    if (selectsUnitsItem(item)) found = true;
  });
  return found;
}

/**
 * Format 5 items whose Random groups select units, with these condition
 * sets among their groups: the listed groups, then the sets not listed (the
 * format upgrade links each group to the set of its name).
 */
function withConditionGroups(items: unknown[], sets: string[]): unknown[] {
  const copy = structuredClone(items);
  forEachItem<Format5Item>(copy, (item) => {
    if (!selectsUnitsItem(item)) return;
    const listed = Array.isArray(item.variable!.options) ? (item.variable!.options as { value?: unknown }[]) : [];
    const unlisted = sets.filter((value) => !listed.some((o) => o?.value === value));
    item.variable!.options = [...listed, ...unlisted.map((value) => ({ value }))];
  });
  return copy;
}

/** Where divided units' numbers are stored: table, column and the path to them in it. */
const DIVIDE_COLUMNS = [
  ["studies", "distribution", "->'divide'"],
  ["deployments", "distribution", "->'divide'"],
  ["deployments", "divide", ""],
] as const;

/** The stored value without the divide's `priority`, and without a batch size unless it went with batches. */
function withoutPriority(column: string, path: string) {
  const divide = `("${column}"${path})`;
  const kept = `CASE WHEN ${divide}->>'priority' = 'batch' THEN ${divide} - 'priority' ELSE ${divide} - 'priority' - 'batchSize' END`;
  return sql.raw(path ? `jsonb_set("${column}", '{divide}', ${kept})` : kept);
}
