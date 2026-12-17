import {
  DESIGN_FORMAT_VERSION,
  EMPTY_SESSION,
  usedUnitFields,
  type UnitChanges,
  type UnitData,
  type UnitDataValue,
  type UnitField,
  type UnitMeta,
  type UnitResponse,
} from "@annotinder/contracts";
import { and, asc, desc, eq, exists, inArray, isNotNull, isNull, notExists, or, sql, type SQL } from "drizzle-orm";
import { row, rows, type Db } from "../db/index.js";
import { lockUnits } from "../db/locks.js";
import {
  annotationValues,
  designVersions,
  unitDraft,
  unitFieldNames,
  unitSetMembers,
  unitSets,
  unitValues,
  unitVersionFields,
  unitVersions,
  units,
} from "../db/schema/index.js";
import {
  anyOf,
  unitDataHash,
  unitDeployed,
  unitDraftData,
  unitsId,
  unitValueHash,
  unitVersionData,
} from "../db/sql.js";
import { designVersionItems, designVersionUnits, type DesignVersionRow } from "./designVersions.js";
import { newerThan } from "./paging.js";

// Units (docs/architecture.md §8.4): field values stored once per study
// (unit_values). `unit_draft` is each unit's working copy; deploys make
// versions (unit_versions + unit_version_fields), the current one with
// to_deploy NULL, of the fields the deployed design uses. A replaced
// version no answer points to is deleted at the deploy that replaces it.
// Sets: the draft's and the deployed (`live`) ones.

/** A unit of the draft, with its data. */
export interface UnitRow {
  id: number;
  studyId: number;
  externalId: string;
  /** Of its data: changes when its content does. */
  hash: string;
  data: UnitData;
  /** A coder answered about it. */
  coded: boolean;
  /** Coders get it: it has a current version. */
  deployed: boolean;
}

/** Which draft units (`draftUnits`): by id or external id, or a page of them; `removed`: the removed units instead. */
export interface DraftUnitsQuery {
  ids?: number[];
  externalIds?: string[];
  limit?: number;
  offset?: number;
  removed?: boolean;
}

/** The draft's units, or (`removed`) the units taken out of it. */
const inDraft = (studyId: number, removed = false) => and(eq(units.studyId, studyId), eq(units.inDraft, !removed));

/** A study's draft units (or the removed ones, with their last draft copy) with their data, in id order. */
export async function draftUnits(db: Db, studyId: number, query: DraftUnitsQuery = {}): Promise<UnitRow[]> {
  const withData = db
    .select({
      id: units.id,
      studyId: units.studyId,
      externalId: units.externalId,
      coded: units.coded,
      deployed: unitDeployed(unitsId).as("deployed"),
      data: unitDraftData(units.id).as("data"),
    })
    .from(units)
    .where(
      and(
        inDraft(studyId, query.removed),
        query.ids ? anyOf(units.id, query.ids) : undefined,
        query.externalIds ? anyOf(units.externalId, query.externalIds) : undefined,
      ),
    )
    .orderBy(asc(units.id))
    .$dynamic();
  if (query.limit !== undefined) withData.limit(query.limit);
  if (query.offset !== undefined) withData.offset(query.offset);
  const t = withData.as("t");
  return db
    .select({
      id: t.id,
      studyId: t.studyId,
      externalId: t.externalId,
      coded: t.coded,
      deployed: t.deployed,
      data: t.data,
      hash: unitDataHash(t.data),
    })
    .from(t)
    .orderBy(asc(t.id));
}

/** One field's values in the draft: per unit that has one, its value. */
export async function draftFieldValues(
  db: Db,
  studyId: number,
  field: string,
): Promise<{ externalId: string; value: unknown }[]> {
  return db
    .select({ externalId: units.externalId, value: unitValues.value })
    .from(units)
    .innerJoin(unitDraft, eq(unitDraft.unitId, units.id))
    .innerJoin(unitFieldNames, eq(unitFieldNames.id, unitDraft.fieldId))
    .innerJoin(unitValues, eq(unitValues.id, unitDraft.valueId))
    .where(and(inDraft(studyId), eq(unitFieldNames.name, field)));
}

/** Some fields' values in the draft: per unit, its values in these fields (those it has). */
export async function draftColumnValues(
  db: Db,
  studyId: number,
  fields: readonly string[],
): Promise<Map<number, Record<string, UnitDataValue>>> {
  const values = new Map<number, Record<string, UnitDataValue>>();
  if (fields.length === 0) return values;
  const rows = await db
    .select({ unitId: units.id, field: unitFieldNames.name, value: unitValues.value })
    .from(units)
    .innerJoin(unitDraft, eq(unitDraft.unitId, units.id))
    .innerJoin(unitFieldNames, eq(unitFieldNames.id, unitDraft.fieldId))
    .innerJoin(unitValues, eq(unitValues.id, unitDraft.valueId))
    .where(and(inDraft(studyId), anyOf(unitFieldNames.name, fields)));
  for (const r of rows) values.set(r.unitId, { ...values.get(r.unitId), [r.field]: r.value as UnitDataValue });
  return values;
}

/** The study's latest design version (the draft, or the deployed one if there is no draft). */
export async function latestDesignVersion(db: Db, studyId: number): Promise<DesignVersionRow | undefined> {
  const [latest] = await db
    .select()
    .from(designVersions)
    .where(eq(designVersions.studyId, studyId))
    .orderBy(desc(designVersions.id))
    .limit(1);
  return latest;
}

/** The study's unit fields: the latest design's (docs/architecture.md §8.4). */
export async function getUnitFields(db: Db, studyId: number): Promise<UnitField[]> {
  const latest = await latestDesignVersion(db, studyId);
  return latest ? designVersionUnits(latest).fields : [];
}

/** Units in the draft, or (`removed`) taken out of it. */
export function unitCount(db: Db, studyId: number, removed = false): Promise<number> {
  return db.$count(units, inDraft(studyId, removed));
}

export function toUnitResponse(row: UnitRow): UnitResponse {
  return { id: row.id, externalId: row.externalId, data: row.data, coded: row.coded, deployed: row.deployed };
}

/**
 * A study's draft units (or the `removed` ones) without their data, in id
 * order: what a client compares with its own copy (`hash`). The hash is
 * made in the database, so no unit's data comes to the server for it.
 * `page`: at most `limit` of them, after the unit `after`.
 */
export async function draftUnitMetas(
  db: Db,
  studyId: number,
  page?: { after?: number; limit: number },
  removed = false,
): Promise<UnitMeta[]> {
  const query = db
    .select({
      id: units.id,
      externalId: units.externalId,
      hash: unitDataHash(unitDraftData(units.id)),
      coded: units.coded,
      deployed: unitDeployed(unitsId),
    })
    .from(units)
    .where(and(inDraft(studyId, removed), newerThan(units.id, page?.after)))
    .orderBy(asc(units.id))
    .$dynamic();
  return page ? query.limit(page.limit) : query;
}

/**
 * Writes the unit fields into the design's draft: the latest design version if it
 * is a draft (without a new revision: the fields aren't the editor's
 * edits), else a new draft with the latest version's items.
 */
export async function setUnitFields(db: Db, studyId: number, fields: UnitField[]): Promise<void> {
  const latest = await latestDesignVersion(db, studyId);
  if (latest && !latest.immutable) {
    await db.update(designVersions).set({ units: { fields } }).where(eq(designVersions.id, latest.id));
  } else {
    // A copy of the latest version (items, session, public info), with the new fields
    await db.insert(designVersions).values({
      studyId,
      note: latest ? "Unit fields from an upload" : null,
      formatVersion: latest?.formatVersion ?? DESIGN_FORMAT_VERSION,
      items: latest?.items ?? [],
      units: { fields },
      session: latest?.session ?? EMPTY_SESSION,
      public: latest?.public ?? null,
    });
  }
}

/**
 * Puts units in the draft: new ones, or new content for existing ones
 * (also removed ones: they are restored). Returns their ids by external id.
 */
export async function saveUnits(
  db: Db,
  studyId: number,
  upload: { externalId: string; data: UnitData }[],
): Promise<Map<string, number>> {
  const ids = new Map<string, number>();
  if (upload.length === 0) return ids;
  await lockUnits(db, studyId, "write");
  // Every (field, value) of the upload, as rows
  const all = JSON.stringify(upload.map((u) => u.data));
  const entries = sql`jsonb_array_elements(${all}::jsonb) d, jsonb_each(d) e`;
  await db.execute(sql`
    INSERT INTO ${unitValues} (study_id, hash, value)
    SELECT DISTINCT ${studyId}::int, ${unitValueHash(sql`e.value`)}, e.value FROM ${entries}
    ON CONFLICT DO NOTHING`);
  await db.execute(sql`
    INSERT INTO ${unitFieldNames} (study_id, name)
    SELECT DISTINCT ${studyId}::int, e.key FROM ${entries}
    ON CONFLICT DO NOTHING`);
  for (const unit of upload) {
    const [saved] = await db
      .insert(units)
      .values({ studyId, externalId: unit.externalId, inDraft: true })
      .onConflictDoUpdate({ target: [units.studyId, units.externalId], set: { inDraft: true } })
      .returning({ id: units.id });
    const unitId = saved!.id;
    await db.delete(unitDraft).where(eq(unitDraft.unitId, unitId));
    await db.execute(sql`
      INSERT INTO ${unitDraft} (unit_id, field_id, value_id)
      SELECT ${unitId}::bigint, n.id, v.id FROM jsonb_each(${JSON.stringify(unit.data)}::jsonb) e
      JOIN ${unitFieldNames} n ON n.study_id = ${studyId} AND n.name = e.key
      JOIN ${unitValues} v ON v.study_id = ${studyId} AND v.hash = ${unitValueHash(sql`e.value`)}`);
    ids.set(unit.externalId, unitId);
  }
  await deleteUnusedValues(db, studyId);
  return ids;
}

/** Takes fields out of every draft unit (their values stay in deployed versions). */
export async function dropDraftFields(db: Db, studyId: number, names: string[]): Promise<void> {
  if (names.length === 0) return;
  await lockUnits(db, studyId, "write");
  const fields = db
    .select({ id: unitFieldNames.id })
    .from(unitFieldNames)
    .where(and(eq(unitFieldNames.studyId, studyId), inArray(unitFieldNames.name, names)));
  await db.delete(unitDraft).where(inArray(unitDraft.fieldId, fields));
  await deleteUnusedValues(db, studyId);
}

/**
 * Takes a unit out of the draft and its sets. A unit never deployed and
 * without answers is deleted; otherwise it is removed: it stays, with its
 * draft copy, for its versions and answers, until restored (`saveUnits`).
 */
export async function removeUnit(db: Db, studyId: number, unitId: number): Promise<"deleted" | "removed"> {
  await lockUnits(db, studyId, "write");
  const draftSets = db
    .select({ id: unitSets.id })
    .from(unitSets)
    .where(and(eq(unitSets.studyId, studyId), eq(unitSets.live, false)));
  await db
    .delete(unitSetMembers)
    .where(and(eq(unitSetMembers.unitId, unitId), inArray(unitSetMembers.setId, draftSets)));
  // Only this study's unit: an id of another study's unit removes nothing
  const unit = and(eq(units.studyId, studyId), eq(units.id, unitId));
  const hasVersions = exists(
    db
      .select({ one: sql`1` })
      .from(unitVersions)
      .where(eq(unitVersions.unitId, units.id)),
  );
  const [kept] = await db
    .select({ id: units.id })
    .from(units)
    .where(and(unit, or(eq(units.coded, true), hasVersions)));
  if (kept) await db.update(units).set({ inDraft: false }).where(unit);
  else await db.delete(units).where(unit);
  await deleteUnusedValues(db, studyId);
  return kept ? "removed" : "deleted";
}

/** Values neither a draft nor a version refers to. */
async function deleteUnusedValues(db: Db, studyId: number): Promise<void> {
  await db.delete(unitValues).where(
    and(
      eq(unitValues.studyId, studyId),
      notExists(
        db
          .select({ one: sql`1` })
          .from(unitDraft)
          .where(eq(unitDraft.valueId, unitValues.id)),
      ),
      notExists(
        db
          .select({ one: sql`1` })
          .from(unitVersionFields)
          .where(eq(unitVersionFields.valueId, unitValues.id)),
      ),
    ),
  );
}

/** `AND <field> IN (the ids of the fields named)`; nothing for all fields. */
const ofFields = (studyId: number, field: SQL, names?: readonly string[]) =>
  names
    ? sql` AND ${field} IN (SELECT n.id FROM unit_field_names n WHERE n.study_id = ${studyId} AND ${anyOf(sql`n.name`, names)})`
    : sql``;

/** Per draft unit, its content as a comparable map of field id -> value id (`draft`): all fields, or only those named. */
const draftContent = (studyId: number, names?: readonly string[]) => sql`
  draft AS (
    SELECT u.id AS unit_id,
      COALESCE((SELECT jsonb_object_agg(d.field_id, d.value_id) FROM unit_draft d
        WHERE d.unit_id = u.id${ofFields(studyId, sql`d.field_id`, names)}), '{}') AS content
    FROM units u WHERE u.study_id = ${studyId} AND u.in_draft
  )`;

/** Per unit with a current version, the version's content (`live`), like `draftContent`. */
const liveContent = (studyId: number, names?: readonly string[]) => sql`
  live AS (
    SELECT v.unit_id, v.id AS version_id,
      COALESCE((SELECT jsonb_object_agg(f.field_id, f.value_id) FROM unit_version_fields f
        WHERE f.version_id = v.id${ofFields(studyId, sql`f.field_id`, names)}), '{}') AS content
    FROM unit_versions v WHERE v.study_id = ${studyId} AND v.to_deploy IS NULL
  )`;

/**
 * Which unit fields a deploy's versions hold (docs/architecture.md §8.4):
 * those its design uses (contracts `usedUnitFields`). Deploying the
 * draft units compares them with the deployed versions on these fields;
 * a deploy that keeps the deployed units fills in the fields its design
 * starts using (`added`) from the draft.
 */
export interface VersionScope {
  fields: string[];
  added?: string[];
}

/**
 * The scope of a deploy of a design (`items`): the draft units (`draft`,
 * always the first time), or the deployed ones with the fields the
 * design starts using that the deployed design (`deployedId`) didn't; null
 * when it changes no units.
 */
export async function versionScope(
  db: Db,
  studyId: number,
  items: readonly unknown[],
  draft: boolean,
  deployedId?: number,
): Promise<VersionScope | null> {
  const fields = usedUnitFields(items);
  if (draft || deployedId === undefined) return { fields };
  const [deployed] = await db
    .select({ items: designVersions.items, session: designVersions.session })
    .from(designVersions)
    .where(and(eq(designVersions.studyId, studyId), eq(designVersions.id, deployedId)));
  const before = new Set(deployed ? usedUnitFields(designVersionItems(deployed)) : []);
  const added = fields.filter((f) => !before.has(f));
  return added.length > 0 ? { fields, added } : null;
}

/**
 * Per unit, what its version would hold after a deploy (`target`), next to
 * its current version (`live`, both on the scope's fields). Deploying the
 * drafts: the draft's units; keeping the deployed units: each with the
 * added fields from the draft (where the version has none of its own).
 */
const targets = (studyId: number, scope: VersionScope) =>
  scope.added
    ? sql`WITH ${liveContent(studyId, scope.fields)}, ${draftContent(studyId, scope.added)},
      target AS (SELECT l.unit_id, COALESCE(d.content, '{}') || l.content AS content FROM live l LEFT JOIN draft d ON d.unit_id = l.unit_id)`
    : sql`WITH ${liveContent(studyId, scope.fields)}, ${draftContent(studyId, scope.fields)},
      target AS (SELECT unit_id, content FROM draft)`;

/** The sets' membership, the draft's (`draft_sets`) and the deployed (`live_sets`), as comparable rows. */
const setRows = (studyId: number) => sql`
  draft_sets AS (
    SELECT s.grp, s.name, m.unit_id, m.position FROM unit_sets s LEFT JOIN unit_set_members m ON m.set_id = s.id
    WHERE s.study_id = ${studyId} AND NOT s.live
  ),
  live_sets AS (
    SELECT s.grp, s.name, m.unit_id, m.position FROM unit_sets s LEFT JOIN unit_set_members m ON m.set_id = s.id
    WHERE s.study_id = ${studyId} AND s.live
  )`;

/**
 * What a deploy (`scope`) changes of the units: added, changed and removed
 * units, and whether the sets differ (only deploying the drafts deploys them).
 */
export async function unitChanges(db: Db, studyId: number, scope: VersionScope): Promise<UnitChanges> {
  const sets = scope.added
    ? sql`false`
    : sql`EXISTS (SELECT * FROM draft_sets EXCEPT SELECT * FROM live_sets)
        OR EXISTS (SELECT * FROM live_sets EXCEPT SELECT * FROM draft_sets)`;
  const changes = await row<UnitChanges>(
    db,
    sql`${targets(studyId, scope)}, ${setRows(studyId)}
    SELECT
      (SELECT count(*)::int FROM target t WHERE NOT EXISTS (SELECT 1 FROM live l WHERE l.unit_id = t.unit_id)
        AND NOT EXISTS (SELECT 1 FROM unit_versions v WHERE v.unit_id = t.unit_id)) AS added,
      (SELECT count(*)::int FROM target t WHERE NOT EXISTS (SELECT 1 FROM live l WHERE l.unit_id = t.unit_id)
        AND EXISTS (SELECT 1 FROM unit_versions v WHERE v.unit_id = t.unit_id)) AS restored,
      (SELECT count(*)::int FROM target t JOIN live l ON l.unit_id = t.unit_id WHERE l.content <> t.content) AS changed,
      (SELECT count(*)::int FROM live l WHERE NOT EXISTS (SELECT 1 FROM target t WHERE t.unit_id = l.unit_id)) AS removed,
      ${sets} AS sets`,
  );
  return changes!;
}

/**
 * A digest of the draft units' content and the draft's sets: it changes
 * whenever a unit or a set does (a deploy's confirmation token covers it,
 * shared/deployPlan.ts). Made in the database, without the units' data.
 */
export async function draftFingerprint(db: Db, studyId: number): Promise<string> {
  const found = await row<{ units: string | null; sets: string | null }>(
    db,
    sql`WITH ${draftContent(studyId)}, ${setRows(studyId)}
    SELECT
      (SELECT md5(string_agg(d.unit_id || '=' || d.content::text, ',' ORDER BY d.unit_id)) FROM draft d) AS units,
      (SELECT md5(string_agg(concat_ws('|', s.grp, s.name, s.unit_id, s.position), ',' ORDER BY s.grp, s.name, s.position, s.unit_id)) FROM draft_sets s) AS sets`,
  );
  return `${found?.units ?? ""}:${found?.sets ?? ""}`;
}

/** Whether a change summary changes anything. */
export const anyUnitChanges = (c: UnitChanges) =>
  c.added > 0 || c.restored > 0 || c.changed > 0 || c.removed > 0 || c.sets;

/**
 * Deploys the units as deployment version `deploy` (`scope`): a new
 * version for every added or changed unit (the current one closes),
 * removed units' versions close; deploying the drafts, the draft's sets
 * become the live ones. Replaced versions no answer points to are deleted,
 * with units nothing keeps and values nothing refers to.
 */
export async function deployUnits(db: Db, studyId: number, deploy: number, scope: VersionScope): Promise<void> {
  await lockUnits(db, studyId, "write");
  await deployUnitVersions(db, studyId, deploy, scope);
  if (!scope.added) await deployDraftSets(db, studyId);
  await deleteReplacedUnits(db, studyId);
}

/**
 * Closes the current versions of changed and removed units (as of the
 * deployment before `deploy`) and opens a new version, with the scope's
 * fields, for every added or changed unit.
 */
async function deployUnitVersions(db: Db, studyId: number, deploy: number, scope: VersionScope): Promise<void> {
  // Added or changed units with their new content (and the version they replace, if any), and removed ones
  const changed = await rows<{ unitId: number; versionId: number | null; content: Record<string, number> | null }>(
    db,
    sql`${targets(studyId, scope)}
    SELECT t.unit_id AS "unitId", l.version_id AS "versionId", t.content FROM target t LEFT JOIN live l ON l.unit_id = t.unit_id
    WHERE l.unit_id IS NULL OR l.content <> t.content
    UNION ALL
    SELECT l.unit_id, l.version_id, NULL FROM live l WHERE NOT EXISTS (SELECT 1 FROM target t WHERE t.unit_id = l.unit_id)`,
  );
  const closing = changed.flatMap((c) => (c.versionId === null ? [] : [c.versionId]));
  if (closing.length > 0)
    await db
      .update(unitVersions)
      .set({ toDeploy: deploy - 1 })
      .where(anyOf(unitVersions.id, closing));
  const contents = changed.filter((c) => c.content !== null);
  if (contents.length === 0) return;
  await db.execute(sql`INSERT INTO unit_versions (study_id, unit_id, from_deploy)
    SELECT ${studyId}, u.id, ${deploy} FROM units u WHERE ${anyOf(
      sql`u.id`,
      contents.map((c) => c.unitId),
    )}`);
  const byUnit = JSON.stringify(Object.fromEntries(contents.map((c) => [c.unitId, c.content])));
  await db.execute(sql`INSERT INTO unit_version_fields (version_id, field_id, value_id)
    SELECT v.id, e.key::int, e.value::bigint FROM jsonb_each(${byUnit}::jsonb) c
    JOIN unit_versions v ON v.unit_id = c.key::int AND v.study_id = ${studyId} AND v.from_deploy = ${deploy}
    CROSS JOIN LATERAL jsonb_each_text(c.value) e`);
}

/** Makes the draft's sets the live ones. */
async function deployDraftSets(db: Db, studyId: number): Promise<void> {
  await db.delete(unitSets).where(and(eq(unitSets.studyId, studyId), eq(unitSets.live, true)));
  await db.execute(sql`
    WITH copied AS (
      INSERT INTO unit_sets (study_id, live, grp, name)
      SELECT study_id, true, grp, name FROM unit_sets WHERE study_id = ${studyId} AND NOT live
      RETURNING id, grp, name
    )
    INSERT INTO unit_set_members (set_id, unit_id, position)
    SELECT c.id, m.unit_id, m.position FROM copied c
    JOIN unit_sets s ON s.study_id = ${studyId} AND NOT s.live AND s.grp = c.grp AND s.name = c.name
    JOIN unit_set_members m ON m.set_id = s.id`);
}

/** Deletes replaced unit versions nobody coded, units nothing keeps, and values nothing refers to. */
async function deleteReplacedUnits(db: Db, studyId: number): Promise<void> {
  await db.delete(unitVersions).where(
    and(
      eq(unitVersions.studyId, studyId),
      isNotNull(unitVersions.toDeploy),
      notExists(
        db
          .select({ one: sql`1` })
          .from(annotationValues)
          .where(eq(annotationValues.unitVersionId, unitVersions.id)),
      ),
    ),
  );
  await db.delete(units).where(
    and(
      eq(units.studyId, studyId),
      eq(units.inDraft, false),
      eq(units.coded, false),
      notExists(
        db
          .select({ one: sql`1` })
          .from(unitVersions)
          .where(eq(unitVersions.unitId, units.id)),
      ),
    ),
  );
  await deleteUnusedValues(db, studyId);
}

/** A unit as coders get it: deployed (its current version), or (a preview) the draft. */
export interface ServedUnitRow {
  id: number;
  externalId: string;
  /** The current version (0 for a draft: previews keep nothing). */
  versionId: number;
  hash: string;
  data: UnitData;
}

/** Units as coders get them, by id: the current versions (`live`), or the drafts (previews). */
export async function servedUnits(db: Db, studyId: number, live: boolean, ids: number[]): Promise<ServedUnitRow[]> {
  if (!live) return (await draftUnits(db, studyId, { ids })).map((r) => ({ ...r, versionId: 0 }));
  const t = db
    .select({
      id: units.id,
      externalId: units.externalId,
      versionId: sql<number>`${unitVersions.id}`.as("version_id"),
      data: unitVersionData(unitVersions.id).as("data"),
    })
    .from(units)
    .innerJoin(unitVersions, and(eq(unitVersions.unitId, units.id), isNull(unitVersions.toDeploy)))
    .where(and(eq(units.studyId, studyId), anyOf(units.id, ids)))
    .as("t");
  return db
    .select({ id: t.id, externalId: t.externalId, versionId: t.versionId, data: t.data, hash: unitDataHash(t.data) })
    .from(t);
}

/** The ids of a study's units: the deployed ones (with a current version, `live`) or the draft's. */
export async function unitIds(db: Db, studyId: number, live: boolean): Promise<number[]> {
  const found = live
    ? await db
        .selectDistinct({ id: unitVersions.unitId })
        .from(unitVersions)
        .where(and(eq(unitVersions.studyId, studyId), isNull(unitVersions.toDeploy)))
        .orderBy(asc(unitVersions.unitId))
    : await db.select({ id: units.id }).from(units).where(inDraft(studyId)).orderBy(asc(units.id));
  return found.map((r) => r.id);
}
