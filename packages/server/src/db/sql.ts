import { sql, type AnyColumn, type SQL, type SQLWrapper, type Table } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { AccountRole, Role, ServedKind, UnitData } from "@annotinder/contracts";
import { roles, unitDraft, unitFieldNames, units, unitValues, unitVersionFields, users } from "./schema/index.js";

// SQL expressions used inside queries: role resolution and unit data. They
// are TypeScript functions that build SQL (not functions in the database),
// so they're versioned with the code and a schema change never has to
// rewrite them.
//
// Each returns its SQL wrapped once more (`sql\`(${body})\``): in a select
// from one table Drizzle writes the columns directly in a selected
// expression without their table, which would make a correlated subquery
// compare a column with itself. Wrapped, they keep their table.

/**
 * `column = ANY(values)`, with the values as one array parameter: for lists
 * that can be long (a study's units). `inArray` makes a parameter per value,
 * and a query takes at most 65535.
 */
export function anyOf(column: SQLWrapper, values: readonly number[] | readonly string[]): SQL<boolean> {
  return sql<boolean>`${column} = ANY(${sql.param(values)})`;
}

/** A table under another name in a raw subquery: its columns, and what goes after FROM. */
function aliased<T extends Table>(table: T, name: string): [T, SQL] {
  return [alias(table, name) as unknown as T, sql`${table} ${sql.identifier(name)}`];
}

type Columns<K extends string> = { [P in K]: AnyColumn };
type RoleColumns = Columns<"role" | "studyId" | "userId" | "emailDomain" | "requireEmail" | "grantedAt">;
type UserColumns = Columns<"id" | "email" | "emailVerified" | "registeredAt" | "reactivatedAt" | "hasMfa">;

/** Whether an email address is at a domain (`uni.nl`, or `*.uni.nl` for subdomains too); as `emailAtDomain` in shared/accounts.ts. */
function emailAtDomain(email: SQLWrapper, domain: SQLWrapper): SQL<boolean> {
  const host = sql`split_part(${email}, '@', 2)`;
  const body = sql`CASE WHEN left(${domain}, 2) = '*.'
    THEN ${host} = substr(${domain}, 3) OR right(${host}, length(${domain}) - 1) = substr(${domain}, 2)
    ELSE ${host} = ${domain} END`;
  return sql<boolean>`(${body})`;
}

/**
 * Whether role row `r` applies to user `u` (docs/accounts.md "Safeguards"):
 * the user is registered; the role is theirs, their (verified) email
 * domain's, or everyone's (with a verified email, if required); a role of their own granted before
 * they were reactivated needs a second factor; an invitation claimed more
 * than 3 months after it was granted has expired.
 */
export function roleApplies(r: RoleColumns, u: UserColumns): SQL<boolean> {
  const body = sql`${u.registeredAt} IS NOT NULL
    AND (${r.userId} IS NULL OR ${r.userId} = ${u.id})
    AND (${r.emailDomain} IS NULL OR (${u.emailVerified} IS TRUE AND ${emailAtDomain(u.email, r.emailDomain)}))
    AND (${r.userId} IS NOT NULL OR ${r.emailDomain} IS NOT NULL OR NOT ${r.requireEmail} OR ${u.emailVerified} IS TRUE)
    AND NOT COALESCE(${r.userId} IS NOT NULL AND ${r.grantedAt} < ${u.reactivatedAt} AND NOT ${u.hasMfa}, false)
    AND NOT COALESCE(${r.userId} IS NOT NULL AND ${u.registeredAt} > ${r.grantedAt} + interval '3 months', false)`;
  return sql<boolean>`(${body})`;
}

/** A user's account role: the highest server role that applies to them (admin, researcher), else `user`. */
export function accountRole(userId: SQLWrapper | number): SQL<AccountRole> {
  const [u, fromUsers] = aliased(users, "account_role_user");
  const [r, fromRoles] = aliased(roles, "account_role_role");
  const highest = sql`
    SELECT CASE max(CASE ${r.role} WHEN 'admin' THEN 2 WHEN 'researcher' THEN 1 END) WHEN 2 THEN 'admin' WHEN 1 THEN 'researcher' END
    FROM ${fromUsers}, ${fromRoles}
    WHERE ${u.id} = ${userId} AND ${r.studyId} IS NULL AND ${roleApplies(r, u)}`;
  return sql<AccountRole>`COALESCE((${highest}), 'user')`;
}

/** A user's role on a study: the highest study role that applies to them (ADMIN, WRITE, READ), else NULL. */
export function studyRole(studyId: SQLWrapper | number, userId: SQLWrapper | number): SQL<Role | null> {
  const [u, fromUsers] = aliased(users, "study_role_user");
  const [r, fromRoles] = aliased(roles, "study_role_role");
  const highest = sql`
    SELECT CASE max(CASE ${r.role} WHEN 'ADMIN' THEN 3 WHEN 'WRITE' THEN 2 WHEN 'READ' THEN 1 END) WHEN 3 THEN 'ADMIN' WHEN 2 THEN 'WRITE' WHEN 1 THEN 'READ' END
    FROM ${fromUsers}, ${fromRoles}
    WHERE ${u.id} = ${userId} AND ${r.studyId} = ${studyId} AND ${roleApplies(r, u)}`;
  return sql<Role | null>`(${highest})`;
}

/** A unit field value's hash (unit_values.hash): sha256 of its JSON. */
export function unitValueHash(value: SQLWrapper): SQL<Uint8Array> {
  const body = sql`sha256(convert_to((${value})::text, 'UTF8'))`;
  return sql<Uint8Array>`(${body})`;
}

/** A unit's data's hash, as hex text (what clients compare). */
export function unitDataHash(data: SQLWrapper): SQL<string> {
  const body = sql`encode(sha256(convert_to((${data})::text, 'UTF8')), 'hex')`;
  return sql<string>`(${body})`;
}

/** A unit's draft data (field name -> value). */
export function unitDraftData(unitId: SQLWrapper | number): SQL<UnitData> {
  const body = sql`
    SELECT COALESCE(jsonb_object_agg(${unitFieldNames.name}, ${unitValues.value}), '{}'::jsonb)
    FROM ${unitDraft}
    JOIN ${unitFieldNames} ON ${unitFieldNames.id} = ${unitDraft.fieldId}
    JOIN ${unitValues} ON ${unitValues.id} = ${unitDraft.valueId}
    WHERE ${unitDraft.unitId} = ${unitId}`;
  return sql<UnitData>`(${body})`;
}

/** `units.id` with its table: drizzle leaves the table out in a query of one table. */
export const unitsId = sql`${units}.id`;

/**
 * Whether coders get a unit: it has a current version (not: it is removed,
 * or not deployed yet). `unitId` qualified (`unitsId`): a bare `id` would be the version's.
 */
export function unitDeployed(unitId: SQLWrapper): SQL<boolean> {
  return sql<boolean>`EXISTS (SELECT 1 FROM unit_versions cv WHERE cv.unit_id = ${unitId} AND cv.to_deploy IS NULL)`;
}

/** A unit version's data (field name -> value). */
export function unitVersionData(versionId: SQLWrapper | number): SQL<UnitData> {
  const body = sql`
    SELECT COALESCE(jsonb_object_agg(${unitFieldNames.name}, ${unitValues.value}), '{}'::jsonb)
    FROM ${unitVersionFields}
    JOIN ${unitFieldNames} ON ${unitFieldNames.id} = ${unitVersionFields.fieldId}
    JOIN ${unitValues} ON ${unitValues.id} = ${unitVersionFields.valueId}
    WHERE ${unitVersionFields.versionId} = ${versionId}`;
  return sql<UnitData>`(${body})`;
}

/**
 * A stored answer (`annotation_values.value`) without the unit's text: its
 * spans keep where they are (offset and length) but their slices' `text`,
 * which quotes the unit, is emptied. For whoever may read answers but not
 * unit data (no `units:read`). Other answers as they are.
 */
export function answerWithoutUnitText(value: SQLWrapper): SQL<unknown> {
  const body = sql`
    CASE WHEN jsonb_typeof(${value}->'spans') = 'array' THEN jsonb_set(${value}, '{spans}', (
      SELECT COALESCE(jsonb_agg(
        CASE WHEN jsonb_typeof(span->'slices') = 'array' THEN jsonb_set(span, '{slices}', (
          SELECT COALESCE(jsonb_agg(jsonb_set(slice, '{text}', '""'::jsonb) ORDER BY n), '[]'::jsonb)
          FROM jsonb_array_elements(span->'slices') WITH ORDINALITY AS sl(slice, n)
        )) ELSE span END ORDER BY m), '[]'::jsonb)
      FROM jsonb_array_elements(${value}->'spans') WITH ORDINALITY AS sp(span, m)
    )) ELSE ${value} END`;
  return sql`(${body})`;
}

/**
 * What a unit answer's unit was to the coder (contracts `ServedKind`): as
 * recorded when it was handed out (`served`), else, for answers without
 * that record, the unit's deployed test set now (or `none`). Null for
 * answers about no unit.
 */
export function unitKindOf(studyId: SQLWrapper, unitId: SQLWrapper, served: SQLWrapper): SQL<ServedKind | null> {
  return sql`CASE WHEN ${unitId} IS NOT NULL THEN coalesce(${served}, (
    SELECT t.name FROM unit_sets t JOIN unit_set_members m ON m.set_id = t.id
    WHERE t.study_id = ${studyId} AND t.live AND t.grp = 'test_set' AND m.unit_id = ${unitId}
      AND t.name IN ('practice', 'check', 'overlap') LIMIT 1), 'none') END`;
}
