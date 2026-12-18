import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import {
  forEachItem,
  format7ConditionLinks,
  formatSettings,
  groupValueName,
  upgradeDesign,
  type FormatSettings,
} from "@annotinder/contracts";
import { rows, type Db } from "./index.js";

// Data steps (db/upgrade.ts): conversions of stored data that SQL says
// badly, in TypeScript, each applied once (by name, recorded in
// `data_steps`). They run after all SQL migrations, in this order, on the
// current schema: a step reads and writes what the migrations left, and
// where a migration has decided something (such as a study's kind), a step
// keeps to it. A step belongs to a SQL migration (`after`: its index in
// migrations/meta/_journal.json): a study export made after that migration
// doesn't need it (upgradeImported). Steps are added at the end, never
// edited once released; old ones can go once no database or export of
// theirs matters.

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
    // A crowd's link and dividing units were the design's (format 2, 0.10): they are the study's now. Read from
    // the designs before they are upgraded: the latest design for the draft, the deployed one for the deployment.
    // Whether a study is a team or a crowd is migration 0010's (also from these designs)
    name: "0003_study_settings",
    after: 3,
    run: async (db) => {
      // The deployed design last: a crowd's link as deployed wins
      const designs = (await settingDesigns(db)).sort((a, b) => Number(a.deployed) - Number(b.deployed));
      for (const design of designs) {
        const settings = formatSettings({ items: design.items, session: design.session }, design.format_version);
        if (settings?.kind === "crowd") await applyCrowd(db, design, settings);
        if (settings?.distribution) await applyDistribution(db, design, settings);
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
  {
    // "Until coders agree" (the divide's `until`) is a stop item in the design (format 7): one at the end of each
    // unit block with the agreement question, in the latest design for the draft's and in the deployed design for
    // the deployed one's; the numbers keep the agreeing coders as the least coders per unit. A format 2 design has
    // its own `until`, which the format upgrade turns into a stop item
    name: "0008_until_to_stop_items",
    after: 8,
    run: async (db) => {
      const studies = await rows<UntilStudy>(
        db,
        sql`SELECT s."id", s."distribution" AS draft, d."distribution" AS deployed,
              (SELECT max("id") FROM "design_versions" v WHERE v."study_id" = s."id") AS latest,
              d."design_version_id" AS live
            FROM "studies" s LEFT JOIN "deployments" d ON d."study_id" = s."id"
            WHERE s."distribution"->'divide' ? 'until' OR d."distribution"->'divide' ? 'until'`,
      );
      for (const study of studies) {
        const deployedUntil = untilOf(study.deployed?.divide);
        const designs: [number | null, Until | null][] = [
          [study.latest, untilOf(study.draft?.divide)],
          [study.live, deployedUntil],
        ];
        for (const [id, until] of designs) if (id !== null && until) await addStopItems(db, id, until);
        if (study.draft)
          await db.execute(
            sql`UPDATE "studies" SET "distribution" = ${JSON.stringify(withoutUntil(study.draft))}::jsonb WHERE "id" = ${study.id}`,
          );
        if (study.deployed)
          await db.execute(
            sql`UPDATE "deployments" SET "distribution" = ${JSON.stringify(withoutUntil(study.deployed))}::jsonb
                WHERE "study_id" = ${study.id}`,
          );
      }
    },
  },
  {
    // Random groups that linked groups to condition sets (format 7) are group sets of the units (format 8): a group
    // set of the item's name, each group with its condition set's units, the draft's from the latest design and the
    // deployed ones from the deployed design; it is a unit field (type group) of those designs. Coders who had a
    // group keep it as their group. condition_set goes. Read before the format upgrade drops the items
    name: "0012_group_sets",
    after: 12,
    run: async (db) => {
      for (const design of await settingDesigns(db)) {
        const linked = upgradeDesign({ items: design.items, session: design.session }, design.format_version, 7);
        for (const [name, groups] of format7ConditionLinks(linked.items)) {
          if (design.latest) await makeGroupSet(db, design, name, groups, false);
          if (design.deployed) await makeGroupSet(db, design, name, groups, true);
          await db.execute(
            sql`UPDATE "coder_sessions" SET "session" = "session" || jsonb_build_object(${groupValueName(name)}::text, "session"->>${name}::text)
                WHERE "study_id" = ${design.study_id} AND "session" ? ${name}::text`,
          );
        }
      }
      await db.execute(sql`DELETE FROM "unit_sets" WHERE "grp" = 'condition_set'`);
      await db.execute(
        sql`UPDATE "design_versions" SET "units" = jsonb_set("units", '{fields}',
              COALESCE((SELECT jsonb_agg(f) FROM jsonb_array_elements("units"->'fields') f WHERE f->>'name' <> 'condition_set'), '[]'::jsonb))
            WHERE "units"->'fields' @> '[{"name": "condition_set"}]'`,
      );
    },
  },
  {
    // The pseudo-ID is `$session.pseudo_id` (format 9, was `$session.pseudonym`), and a URL parameter named
    // `pseudo_id` gets another name in the format upgrade: the sessions' values under it and the study's return
    // links follow, by the deployed design (else the latest). Read before the format upgrade renames it
    name: "0013_pseudo_id",
    after: 13,
    run: async (db) => {
      const designs = await settingDesigns(db);
      for (const design of designs.filter(
        (d) => d.deployed || !designs.some((o) => o.study_id === d.study_id && o.deployed),
      )) {
        const renamed = pseudoIdParamName(design);
        if (!renamed) continue;
        await db.execute(
          sql`UPDATE "coder_sessions" SET "session" = ("session" - 'pseudo_id') || jsonb_build_object(${renamed}::text, "session"->'pseudo_id')
              WHERE "study_id" = ${design.study_id} AND "session" ? 'pseudo_id'`,
        );
        await db.execute(
          sql`UPDATE "studies" SET "redirect_urls" = regexp_replace("redirect_urls"::text, '[$]session[.]pseudo_id(?![A-Za-z0-9_])', ${`$session.${renamed}`}, 'g')::jsonb
              WHERE "id" = ${design.study_id}`,
        );
      }
      await db.execute(
        sql`UPDATE "studies" SET "redirect_urls" = regexp_replace("redirect_urls"::text, '[$]session[.]pseudonym(?![A-Za-z0-9_])', '$session.pseudo_id', 'g')::jsonb
            WHERE "redirect_urls"::text LIKE '%$session.pseudonym%'`,
      );
    },
  },
  {
    // A URL parameter is a design variable (format 13, `$var.<name>.value`, was `$session.<name>`), and one
    // whose name an item has gets another name in the format upgrade: the sessions' values under it follow,
    // and the study's return links read `$var`, by the deployed design (else the latest)
    name: "0017_url_param_variables",
    after: 17,
    run: async (db) => {
      const designs = await settingDesigns(db);
      for (const design of designs.filter(
        (d) => d.deployed || !designs.some((o) => o.study_id === d.study_id && o.deployed),
      )) {
        for (const [name, renamed] of variableParamNames(design)) {
          if (renamed !== name)
            await db.execute(
              sql`UPDATE "coder_sessions" SET "session" = ("session" - ${name}::text) || jsonb_build_object(${renamed}::text, "session"->${name}::text)
                  WHERE "study_id" = ${design.study_id} AND "session" ? ${name}::text`,
            );
          await db.execute(
            sql`UPDATE "studies" SET "redirect_urls" = regexp_replace("redirect_urls"::text, ${`[$]session[.]${name}(?![A-Za-z0-9_])`}, ${`$var.${renamed}.value`}, 'g')::jsonb
                WHERE "id" = ${design.study_id}`,
          );
        }
      }
    },
  },
];

/** A design's URL parameters that are design variables: their names before format 13 and after (in order). */
function variableParamNames(design: SettingDesign): [string, string][] {
  if (design.format_version >= 13) return [];
  const at12 = upgradeDesign({ items: design.items, session: design.session }, design.format_version, 12);
  const at13 = upgradeDesign(at12, 12, 13);
  const params = (session: unknown) =>
    isObject(session) && Array.isArray(session.urlParams) ? session.urlParams.filter(isObject) : [];
  const after = params(at13.session);
  return params(at12.session).flatMap((p, i) =>
    typeof p.name === "string" && !p.coderDetail && typeof after[i]?.name === "string"
      ? [[p.name, after[i].name as string] as [string, string]]
      : [],
  );
}

/** The name the format upgrade gives a design's URL parameter `pseudo_id` (the parameters keep their order), if it has one. */
function pseudoIdParamName(design: SettingDesign): string | null {
  const names = (session: unknown) =>
    isObject(session) && Array.isArray(session.urlParams)
      ? session.urlParams.map((p: unknown) => (isObject(p) ? p.name : undefined))
      : [];
  const at = names(design.session).indexOf("pseudo_id");
  if (at < 0) return null;
  const upgraded = upgradeDesign({ items: design.items, session: design.session }, design.format_version);
  const name = names(upgraded.session)[at];
  return typeof name === "string" ? name : null;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * A group set of the units from the condition sets Random groups linked
 * their groups to (`groups`: group -> condition set, or none: a group
 * without units): the draft's or the deployed (`live`) sets.
 */
async function makeGroupSet(
  db: Db,
  design: SettingDesign,
  name: string,
  groups: Map<string, string | null>,
  live: boolean,
): Promise<void> {
  for (const [group, conditionSet] of groups) {
    const [made] = await rows<{ id: number }>(
      db,
      sql`INSERT INTO "unit_sets" ("study_id", "live", "grp", "name") VALUES (${design.study_id}, ${live}, ${name}, ${group})
          ON CONFLICT DO NOTHING RETURNING "id"`,
    );
    if (!made || conditionSet === null) continue;
    await db.execute(
      sql`INSERT INTO "unit_set_members" ("set_id", "unit_id", "position")
          SELECT ${made.id}, m."unit_id", m."position" FROM "unit_set_members" m JOIN "unit_sets" s ON s."id" = m."set_id"
          WHERE s."study_id" = ${design.study_id} AND s."live" = ${live} AND s."grp" = 'condition_set' AND s."name" = ${conditionSet}`,
    );
  }
}

/** "Until coders agree" as stored before format 7: `agree` coders gave the same answer to one of `questions`. */
interface Until {
  agree: number;
  questions: string[];
}
type StoredDivide = Record<string, unknown> & { until?: Until; codersPerUnit?: { min?: number; max?: number } };
interface UntilStudy {
  id: number;
  draft: { divide?: StoredDivide } | null;
  deployed: { divide?: StoredDivide } | null;
  latest: number | null;
  live: number | null;
}

const untilOf = (divide: StoredDivide | null | undefined): Until | null => divide?.until ?? null;

/** A divide without `until`: its agreeing coders are the least coders per unit. */
function divideWithoutUntil(divide: StoredDivide): StoredDivide {
  const { until, ...rest } = divide;
  if (!until) return divide;
  return { ...rest, codersPerUnit: { min: until.agree, ...rest.codersPerUnit } };
}

/** A distribution without its divide's `until`. */
function withoutUntil<T extends { divide?: StoredDivide } | null>(distribution: T): T {
  return distribution?.divide ? { ...distribution, divide: divideWithoutUntil(distribution.divide) } : distribution;
}

/** Adds the stop item for "until coders agree" to a design version's unit blocks with an agreement question (format 3 and later). */
async function addStopItems(db: Db, designVersionId: number, until: Until): Promise<void> {
  const [design] = await rows<{ items: unknown[]; format_version: number }>(
    db,
    sql`SELECT "items", "format_version" FROM "design_versions" WHERE "id" = ${designVersionId}`,
  );
  if (!design || design.format_version < 3) return;
  const items = withUntilStops(design.items, until);
  await db.execute(
    sql`UPDATE "design_versions" SET "items" = ${JSON.stringify(items)}::jsonb WHERE "id" = ${designVersionId}`,
  );
}

/** Items with a stop item ("agreed") at the end of each unit loop that asks one of `until.questions` (not twice). */
function withUntilStops(items: unknown[], until: Until): unknown[] {
  const copy = structuredClone(items);
  type Raw = { type?: unknown; name?: unknown; children?: unknown; when?: unknown };
  forEachItem<Raw>(copy, (item) => {
    if (item.type !== "unit_loop" || !Array.isArray(item.children)) return;
    const children = item.children as Raw[];
    const question = children.find((c) => c?.type === "question" && until.questions.includes(String(c.name)))?.name;
    if (typeof question !== "string") return "skip";
    const stop = { type: "stop", reason: "agreed", when: [{ question, agree: until.agree }] };
    if (!children.some((c) => JSON.stringify(c) === JSON.stringify(stop))) children.push(stop);
    return "skip";
  });
  return copy;
}

/** A design a study's settings are read from: its latest (the draft's) or its deployed one. */
interface SettingDesign {
  id: number;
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
          SELECT dv."id", dv."study_id", dv."format_version", dv."items", dv."session",
            dv."id" IS NOT DISTINCT FROM d."design_version_id" AS deployed,
            dv."id" = (SELECT max("id") FROM "design_versions" l WHERE l."study_id" = dv."study_id") AS latest
          FROM "design_versions" dv LEFT JOIN "deployments" d ON d."study_id" = dv."study_id"
        ) v WHERE deployed OR latest`,
  );
}

/**
 * A 0.10 design's crowd link, as a crowd study's: its participant id (none:
 * a single link) and most coders; the deployed design's also as deployed
 * (migration 0019_deployed_coders_setup ran before, with none yet).
 */
async function applyCrowd(db: Db, design: SettingDesign, settings: FormatSettings): Promise<void> {
  const param = settings.participantParam ? JSON.stringify(settings.participantParam) : null;
  const most = settings.maxCoders ?? null;
  await db.execute(
    sql`UPDATE "studies" SET "participant_param" = ${param}::jsonb, "max_coders" = ${most}
        WHERE "id" = ${design.study_id} AND "kind" = 'crowd'`,
  );
  if (design.deployed)
    await db.execute(
      sql`UPDATE "deployments" d SET "participant_param" = ${param}::jsonb, "max_coders" = ${most}
          FROM "studies" s WHERE s."id" = d."study_id" AND d."study_id" = ${design.study_id} AND s."kind" = 'crowd'`,
    );
}

/** A design's distribution as the study's: the deployed design's as deployed, the latest as the draft. */
async function applyDistribution(db: Db, design: SettingDesign, { distribution }: FormatSettings): Promise<void> {
  const value = JSON.stringify(distribution);
  if (design.deployed)
    await db.execute(
      sql`UPDATE "deployments" SET "distribution" = ${value}::jsonb WHERE "study_id" = ${design.study_id}`,
    );
  if (design.latest)
    await db.execute(sql`UPDATE "studies" SET "distribution" = ${value}::jsonb WHERE "id" = ${design.study_id}`);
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
] as const;

/** The stored value without the divide's `priority`, and without a batch size unless it went with batches. */
function withoutPriority(column: string, path: string) {
  const divide = `("${column}"${path})`;
  const kept = `CASE WHEN ${divide}->>'priority' = 'batch' THEN ${divide} - 'priority' ELSE ${divide} - 'priority' - 'batchSize' END`;
  return sql.raw(path ? `jsonb_set("${column}", '{divide}', ${kept})` : kept);
}
