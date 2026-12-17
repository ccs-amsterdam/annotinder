import {
  ALL_UNITS_SET,
  CODER_SET,
  designGroupSets,
  designSetColumns,
  fieldNameProblem,
  isRoleColumn,
  roleColumnProblem,
  setKey,
  setsFromColumn,
  TEST_SET,
  usedUnitFields,
  type SetGroupResponse,
  type TopLevelItem,
  type UnitSet,
} from "@annotinder/contracts";
import { and, asc, eq, or, sql } from "drizzle-orm";
import { anyOf } from "../db/sql.js";
import type { Db } from "../db/index.js";
import { deployments, designVersions, unitSetMembers, unitSets, units } from "../db/schema/index.js";
import { designVersionItems } from "./designVersions.js";
import { HttpError } from "./http.js";
import { firstDuplicate } from "./lists.js";
import { checkCoderSet } from "./studyCoders.js";
import { getDistribution } from "./distribution.js";
import { whoCodes } from "./studies.js";
import { draftUnits, dropDraftFields, getUnitFields, setUnitFields, unitIds } from "./units.js";
import { lockUnits } from "../db/locks.js";
import type { DeploymentSpec } from "../runtime/types.js";

// The sets with a role (docs/architecture.md §6: `coder_set`, `part_set`,
// `test_set`) and a crowd's group sets (§6.4), apart from the units' data:
// `unit_sets` (set column `grp`, set `name`) and their units
// (`unit_set_members`), with an optional position. A set is in position
// order if its units have positions, else in the units' order. Two copies
// (docs/architecture.md §8.4): the draft's, and the deployed (`live`) ones a
// deploy copies from it.

/** A column's sets (none when there is no such column). */
export const columnSets = (groups: readonly SetGroupResponse[], column: string): UnitSet[] =>
  groups.find((g) => g.name === column)?.sets ?? [];

/** The test units: the units of the test sets. */
export const testUnitIds = (groups: readonly SetGroupResponse[]): Set<number> =>
  new Set(columnSets(groups, TEST_SET).flatMap((s) => s.unitIds));

/** A column of the draft. */
const draftGroup = (studyId: number, group: string) =>
  and(eq(unitSets.studyId, studyId), eq(unitSets.live, false), eq(unitSets.grp, group));

/** The study's columns with their sets, in order (columns and sets by name): the draft's, or the deployed ones (`live`). */
export async function listSetGroups(db: Db, studyId: number, live = false): Promise<SetGroupResponse[]> {
  // Empty sets too (a set without units yet still names a link, a set to assign)
  const rows = await db
    .select({
      grp: unitSets.grp,
      name: unitSets.name,
      unitId: unitSetMembers.unitId,
      position: unitSetMembers.position,
    })
    .from(unitSets)
    .leftJoin(unitSetMembers, eq(unitSetMembers.setId, unitSets.id))
    .where(and(eq(unitSets.studyId, studyId), eq(unitSets.live, live)))
    .orderBy(
      asc(unitSets.grp),
      asc(unitSets.name),
      sql`${unitSetMembers.position} NULLS LAST`,
      asc(unitSetMembers.unitId),
    );
  const groups = new Map<string, Map<string, UnitSet>>();
  for (const r of rows) {
    if (!groups.has(r.grp)) groups.set(r.grp, new Map());
    const sets = groups.get(r.grp)!;
    if (!sets.has(r.name)) sets.set(r.name, { name: r.name, unitIds: [], ordered: false });
    const set = sets.get(r.name)!;
    if (r.unitId !== null) set.unitIds.push(r.unitId);
    if (r.position !== null) set.ordered = true;
  }
  return [...groups].map(([name, sets]) => ({ name: name as SetGroupResponse["name"], sets: [...sets.values()] }));
}

/**
 * Makes or replaces a set column of the draft (one with a role, or a group
 * set: any other name, a crowd's only): its sets' units, in order
 * (positions for ordered sets). Units must be the draft's; `test_set`
 * takes only the test sets, one per unit. `coder_set`'s sets are coders of
 * the study who sign in (400 naming the ones that aren't).
 */
export async function putSetGroup(db: Db, studyId: number, group: string, sets: UnitSet[]): Promise<void> {
  await lockUnits(db, studyId, "write");
  const nameProblem = fieldNameProblem(group);
  if (nameProblem) throw new HttpError(400, `Column '${group}': ${nameProblem}`);
  if (!isRoleColumn(group) && (await whoCodes(db, studyId)).kind === "team")
    throw new HttpError(
      400,
      `'${group}' is not a column with a role (coder_set, part_set, test_set); only a crowd has group sets`,
    );
  const problem = roleColumnProblem(group, sets);
  if (problem) throw new HttpError(400, `${group}: ${problem}`);
  if (group === CODER_SET)
    await checkCoderSet(
      db,
      studyId,
      sets.map((s) => s.name),
    );
  const twice = firstDuplicate(sets.map((s) => s.name));
  if (twice !== undefined) throw new HttpError(400, `Set '${twice}' is given twice`);
  const ids = [...new Set(sets.flatMap((s) => s.unitIds))];
  if (ids.length > 0) {
    const own = new Set(
      (
        await db
          .select({ id: units.id })
          .from(units)
          .where(and(eq(units.studyId, studyId), anyOf(units.id, ids), eq(units.inDraft, true)))
      ).map((r) => r.id),
    );
    const foreign = ids.filter((id) => !own.has(id));
    if (foreign.length > 0) throw new HttpError(400, `Not units of this study: ${foreign.slice(0, 10).join(", ")}`);
  }
  await db.delete(unitSets).where(draftGroup(studyId, group));
  for (const set of sets) {
    const [created] = await db
      .insert(unitSets)
      .values({ studyId, live: false, grp: group, name: set.name })
      .returning({ id: unitSets.id });
    const members = [...new Set(set.unitIds)];
    if (members.length === 0) continue;
    // One array parameter per column: a set can have many units
    const positions = members.map((_, i) => (set.ordered ? i + 1 : null));
    await db.execute(sql`
      INSERT INTO ${unitSetMembers} (set_id, unit_id, position)
      SELECT ${created!.id}, * FROM unnest(${sql.param(members)}::bigint[], ${sql.param(positions)}::int[])`);
  }
}

/** Deletes a set column of the draft. */
export async function deleteSetGroup(db: Db, studyId: number, group: string): Promise<boolean> {
  await lockUnits(db, studyId, "write");
  const deleted = await db.delete(unitSets).where(draftGroup(studyId, group)).returning({ id: unitSets.id });
  return deleted.length > 0;
}

/**
 * Makes or replaces a set column of the draft from a unit field: each of
 * its values a set (contracts `setsFromColumn`), and the field leaves the
 * units' data and the unit fields. 409 while the deployed or latest design
 * uses the field. A coder set's values name coders by id or email address
 * (`coderIdOf`).
 */
export async function putSetGroupFromColumn(
  db: Db,
  studyId: number,
  group: string,
  column: string,
  coderIdOf: (value: string) => string | undefined,
): Promise<void> {
  const fields = await getUnitFields(db, studyId);
  if (!fields.some((f) => f.name === column)) throw new HttpError(400, `The units have no field '${column}'`);
  if ((await currentDesigns(db, studyId)).some((items) => usedUnitFields(items).includes(column)))
    throw new HttpError(409, `The design uses ${column}: remove it from the design first`, "column_in_use");
  const values = (await draftUnits(db, studyId)).map((u) => ({
    unitId: u.id,
    externalId: u.externalId,
    value: u.data[column] ?? null,
  }));
  const sets = setsFromColumn(values);
  if ("error" in sets) throw new HttpError(400, `${column}: ${sets.error}`);
  await putSetGroup(db, studyId, group, group === CODER_SET ? byCoder(sets, coderIdOf) : sets);
  await dropDraftFields(db, studyId, [column]);
  await setUnitFields(
    db,
    studyId,
    fields.filter((f) => f.name !== column),
  );
}

/** A coder set's sets by coder id: values that name one coder (`anna@uni.nl`, `Anna@uni.nl`, her id) are one set. */
function byCoder(sets: UnitSet[], coderIdOf: (value: string) => string | undefined): UnitSet[] {
  const merged = new Map<string, UnitSet>();
  for (const set of sets) {
    const name = coderIdOf(set.name) ?? set.name;
    const before = merged.get(name);
    merged.set(
      name,
      before
        ? { name, unitIds: [...new Set([...before.unitIds, ...set.unitIds])], ordered: before.ordered || set.ordered }
        : { ...set, name },
    );
  }
  return [...merged.values()];
}

/**
 * The sets as the runtime reads them, keyed `column/set`, plus all its units
 * (`__all__`): deployed (`live`), or the draft's (previews).
 */
export async function runtimeSets(db: Db, studyId: number, live: boolean): Promise<DeploymentSpec["sets"]> {
  const allUnitIds = await unitIds(db, studyId, live);
  const groups = await listSetGroups(db, studyId, live);
  return [
    { name: ALL_UNITS_SET, unitIds: allUnitIds, ordered: false },
    ...groups.flatMap((g) =>
      g.sets.map((s) => ({ name: setKey(g.name, s.name), unitIds: s.unitIds, ordered: s.ordered })),
    ),
  ];
}

/**
 * Whether the deployed or latest design selects units by a column
 * (`designSetColumns`) or reads coders' groups in a group set
 * (`designGroupSets`), or the distribution gives out units by `coder_set` (own units).
 */
export async function groupInUse(db: Db, studyId: number, group: string): Promise<boolean> {
  if (group === CODER_SET) {
    const distribution = await getDistribution(db, studyId);
    return distribution.draft.mode === "own" || distribution.deployed?.mode === "own";
  }
  const items = await currentDesigns(db, studyId);
  return items.some((i) => [...designSetColumns(i), ...designGroupSets(i)].includes(group));
}

/** The items of the deployed design and of the latest version (the draft, or the deployed one). */
async function currentDesigns(db: Db, studyId: number): Promise<TopLevelItem[][]> {
  const deployed = db
    .select({ id: deployments.designVersionId })
    .from(deployments)
    .where(eq(deployments.studyId, studyId));
  const latest = db
    .select({ id: sql`max(${designVersions.id})` })
    .from(designVersions)
    .where(eq(designVersions.studyId, studyId));
  const rows = await db
    .select({ items: designVersions.items, session: designVersions.session })
    .from(designVersions)
    .where(
      and(eq(designVersions.studyId, studyId), or(eq(designVersions.id, deployed), eq(designVersions.id, latest))),
    );
  return rows.map(designVersionItems);
}
