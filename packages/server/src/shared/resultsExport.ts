import {
  RESULTS_EXPORT_FORMAT_VERSION,
  coderGroups,
  isRoleColumn,
  unitAssigned,
  type CoderDeletion,
  type TopLevelItem,
  type UnitStop,
} from "@annotinder/contracts";
import { sha256Hex } from "./crypto.js";
import { Zip, ZipDeflate, strToU8 } from "fflate";
import { asc, eq, sql, type SQL } from "drizzle-orm";
import { RELEASE } from "@annotinder/contracts";
import { rows, withoutTimeLimits, type Db } from "../db/index.js";
import { coders, deployments, designVersions, sessionDevices, studies, units as units_ } from "../db/schema/index.js";
import { collectLoops } from "../runtime/designItems.js";
import { DbStore } from "../runtime/dbStore.js";
import { loadStops } from "../runtime/stops.js";
import { answerWithoutUnitText, anyOf, unitDataHash, unitKindOf, unitDeployed, unitVersionData } from "../db/sql.js";
import { listCoderDeletions } from "./coderDeletion.js";
import { deploymentVersions } from "./deployments.js";
import { toDesignVersion } from "./designVersions.js";
import { whoCodes } from "./studies.js";
import { fileDate, fileNamePart, type FileStore } from "./files.js";
import { listCoderProgress } from "./progress.js";
import { listSetGroups } from "./sets.js";
import { getDistribution } from "./distribution.js";
import { unitIds } from "./units.js";
import { openUrlDetails, shownUrlDetails } from "./studyCoders.js";

// The raw results export (docs/api/researcher.md "exportResults"): a zip of
// JSON-lines files, one per table, in the researcher API's shapes. The
// answers and unit versions stream from a database cursor in batches; the
// small tables come whole. One read-only snapshot for all of them. Clients
// shape the data themselves (wide tables, labels, CSV), so one stored
// export serves all of them.

/** Rows per database fetch. */
const BATCH = 5000;

export interface ExportOptions {
  /** Rows per database fetch (tests use a small one). */
  batch?: number;
  /** With coders' names, email addresses and participant ids (who may see them: `maySeeCoderDetails`). Default yes. */
  details?: boolean;
  /** With the units' data (texts, fields: who may see them, `units:read`); without, only their ids and hashes. Default yes. */
  unitData?: boolean;
}

/**
 * Raised when what an export of the same data holds changes, so exports kept from before are made again (2: spans
 * without their text without `units:read`; 3: the unit kind of answers without a record of the unit handed out;
 * 4: whether a unit version's unit is removed).
 */
const EXPORT_REVISION = 4;

/**
 * What an export of the study holds, as a short hash: it changes when
 * answers, unit versions, design versions, deployments, sessions (their
 * ending, deletion requests, display), coders (their names, email addresses
 * and when those were confirmed, pseudo-IDs), devices, deletions or sets
 * change.
 */
export async function exportStamp(db: Db, studyId: number): Promise<string> {
  const [row] = await rows<Record<string, unknown>>(
    db,
    sql`SELECT
      (SELECT concat_ws('/', count(*), max(updated), max(retired_at)) FROM annotation_values WHERE study_id = ${studyId}) AS answers,
      (SELECT max(id) FROM unit_versions WHERE study_id = ${studyId}) AS units,
      (SELECT concat_ws('/', count(*), max(updated)) FROM design_versions WHERE study_id = ${studyId}) AS designs,
      (SELECT max(version) FROM deployment_versions WHERE study_id = ${studyId}) AS deployments,
      (SELECT md5(string_agg(concat_ws('/', id, ended, deletion_request, display, coder), ',' ORDER BY id))
        FROM coder_sessions WHERE study_id = ${studyId}) AS sessions,
      (SELECT md5(string_agg(concat_ws('/', coder, name, email, email_verified_at, pseudo_id), ',' ORDER BY coder))
        FROM coders WHERE study_id = ${studyId}) AS coders,
      (SELECT max(id) FROM session_devices WHERE study_id = ${studyId}) AS devices,
      (SELECT max(id) FROM session_deletions WHERE study_id = ${studyId}) AS deletions,
      (SELECT md5(string_agg(concat_ws('/', m.set_id, m.unit_id, m.position), ',' ORDER BY m.set_id, m.unit_id))
        FROM unit_set_members m JOIN unit_sets s ON s.id = m.set_id WHERE s.study_id = ${studyId}) AS sets`,
  );
  return sha256Hex(JSON.stringify([RESULTS_EXPORT_FORMAT_VERSION, EXPORT_REVISION, row])).slice(0, 16);
}

/**
 * Answers in `AnnotationRow`'s shape (contracts annotations.ts), also reset
 * ones, in the order written; without `withUnitText`, spans without the text
 * they mark (it quotes the unit).
 */
const answersQuery = (studyId: number, withUnitText: boolean): SQL => sql`
  SELECT a.id, a.unit_id AS "unitId", u.external_id AS "externalId", a.session_id AS "sessionId", s.coder,
    a.variable, ${withUnitText ? sql`a.value` : answerWithoutUnitText(sql`a.value`)} AS value, a.design_version_id AS "designVersionId", a.unit_version_id AS "unitVersionId",
    a.device_id AS "deviceId", a.assigned, a.timing, v.first_served AS "servedAt",
    ${unitKindOf(sql.raw("a.study_id"), sql.raw("a.unit_id"), sql.raw("v.kind"))} AS "unitKind", a.created, a.updated,
    a.retired_at AS "retiredAt"
  FROM annotation_values a
  LEFT JOIN units u ON u.id = a.unit_id
  LEFT JOIN coder_sessions s ON s.id = a.session_id
  LEFT JOIN unit_serves v ON v.session_id = a.session_id AND v.unit_id = a.unit_id
  WHERE a.study_id = ${studyId}
  ORDER BY a.id`;

/**
 * Unit versions in `UnitVersion`'s shape (contracts annotations.ts), oldest
 * first; without `withData`, without `data` (the ids and hash still join the answers).
 */
const unitsQuery = (studyId: number, withData: boolean): SQL => sql`
  SELECT id, "unitId", "externalId", ${unitDataHash(sql.raw("data"))} AS hash${withData ? sql`, data` : sql``}, created, removed FROM (
    SELECT v.id, v.unit_id AS "unitId", u.external_id AS "externalId",
      ${unitVersionData(sql.raw("v.id"))} AS data, v.created, NOT ${unitDeployed(sql.raw("v.unit_id"))} AS removed
    FROM unit_versions v JOIN units u ON u.id = v.unit_id
    WHERE v.study_id = ${studyId}
  ) versions ORDER BY id`;

/**
 * The study's coders (however they joined), also ones who haven't started,
 * by id, with how they joined, their pseudo-IDs and their details from the
 * link that aren't personal data (`urlDetails`). Their names, email
 * addresses (with when each was confirmed), participant ids and personal
 * details from the link (`personalUrlDetails`) only with `details`: the
 * download then asks which to include (docs/coder-identity.md, "Results").
 */
async function coderRows(tx: Db, studyId: number, details: boolean) {
  const found = await tx
    .select({
      coder: coders.coder,
      joinedBy: coders.joinedBy,
      blockedAt: coders.blockedAt,
      pseudoId: coders.pseudoId,
      name: coders.name,
      email: coders.email,
      emailVerifiedAt: coders.emailVerifiedAt,
      participantId: coders.participantId,
      urlDetails: coders.urlDetails,
      created: coders.created,
    })
    .from(coders)
    .where(eq(coders.studyId, studyId))
    .orderBy(asc(coders.created), asc(coders.coder));
  const open = await openUrlDetails(tx, studyId);
  return found.map(({ name, email, emailVerifiedAt, participantId, urlDetails, ...coder }) => {
    const personal = Object.fromEntries(Object.entries(urlDetails).filter(([key]) => !open.has(key)));
    return {
      ...coder,
      urlDetails: shownUrlDetails(urlDetails, open),
      ...(details ? { name, email, emailVerifiedAt, participantId, personalUrlDetails: personal } : {}),
    };
  });
}

/** The coders' sessions; without `details`, not the address a coder signed in with. */
async function sessionRows(tx: Db, studyId: number, details: boolean) {
  const sessions = await listCoderProgress(tx, studyId);
  return details ? sessions : sessions.map((session) => ({ ...session, email: undefined }));
}

/** The deletion log, without the entries' own ids; without `details`, not the participant ids kept in it (their hashes stay). */
async function deletionRows(tx: Db, studyId: number, details: boolean) {
  const logged = (await listCoderDeletions(tx, studyId)).map(withoutId);
  return details ? logged : logged.map((d) => ({ ...d, participantId: null }));
}

function withoutId(entry: CoderDeletion): Omit<CoderDeletion, "id"> {
  const { id, ...rest } = entry;
  void id;
  return rest;
}

/** A query's rows in batches, through a cursor (in the caller's transaction). */
async function* batches(tx: Db, name: string, query: SQL, batch: number): AsyncGenerator<unknown[]> {
  await tx.execute(sql`DECLARE ${sql.identifier(name)} NO SCROLL CURSOR FOR ${query}`);
  for (;;) {
    const found = await rows<unknown>(
      tx,
      sql`FETCH ${sql.raw(String(Math.floor(batch)))} FROM ${sql.identifier(name)}`,
    );
    if (found.length === 0) break;
    yield found;
  }
  await tx.execute(sql`CLOSE ${sql.identifier(name)}`);
}

/** A zip of JSON-lines files, made as it is read: its bytes come out of `file` and `end`; it counts each file's rows. */
class JsonLinesZip {
  /** Rows per file, by file name. */
  readonly counts: Record<string, number> = {};
  private readonly out: Uint8Array[] = [];
  private failed: Error | null = null;
  private readonly zip = new Zip((error, chunk) => {
    if (error) this.failed = error;
    else this.out.push(chunk);
  });

  /** A file of JSON lines, from batches of rows. */
  async *file(name: string, source: AsyncIterable<unknown[]> | unknown[]): AsyncGenerator<Uint8Array> {
    const entry = new ZipDeflate(name, { level: 6 });
    this.zip.add(entry);
    this.counts[name] = 0;
    for await (const batch of Array.isArray(source) ? [source] : source) {
      if (batch.length === 0) continue;
      this.counts[name] += batch.length;
      entry.push(strToU8(batch.map((row) => JSON.stringify(row)).join("\n") + "\n"));
      yield* this.take();
    }
    entry.push(new Uint8Array(0), true);
    yield* this.take();
  }

  /** The last file, a text, and the end of the zip. */
  *end(name: string, text: string): Generator<Uint8Array> {
    const entry = new ZipDeflate(name, { level: 6 });
    this.zip.add(entry);
    entry.push(strToU8(text), true);
    this.zip.end();
    yield* this.take();
  }

  /** The bytes made so far. */
  private *take(): Generator<Uint8Array> {
    if (this.failed) throw this.failed;
    while (this.out.length > 0) yield this.out.shift()!;
  }
}

/** The design versions; `number`: the version's number as researchers see it (its place among the study's versions). */
async function designVersionRows(tx: Db, studyId: number) {
  const who = await whoCodes(tx, studyId);
  const versions = await tx
    .select()
    .from(designVersions)
    .where(eq(designVersions.studyId, studyId))
    .orderBy(asc(designVersions.id));
  return versions.map((v, i) => ({ ...toDesignVersion(v, who), number: i + 1 }));
}

/** The devices coders' sessions ran on. */
const deviceRows = (tx: Db, studyId: number) =>
  tx
    .select({
      id: sessionDevices.id,
      sessionId: sessionDevices.sessionId,
      type: sessionDevices.deviceType,
      browser: sessionDevices.browser,
      os: sessionDevices.os,
      created: sessionDevices.created,
    })
    .from(sessionDevices)
    .where(eq(sessionDevices.studyId, studyId))
    .orderBy(asc(sessionDevices.id));

/**
 * The stopped units (`UnitStop`): the deployed design's stop items that hold
 * for the units' current answers (none before a deploy).
 */
export async function stoppedUnits(tx: Db, studyId: number): Promise<UnitStop[]> {
  const [deployed] = await tx
    .select({ items: designVersions.items })
    .from(deployments)
    .innerJoin(designVersions, eq(designVersions.id, deployments.designVersionId))
    .where(eq(deployments.studyId, studyId));
  if (!deployed) return [];
  const items = deployed.items as TopLevelItem[];
  const design = {
    loops: new Map(collectLoops(items).map((l) => [l.key, l])),
    groupSets: (await listSetGroups(tx, studyId, true)).map((g) => g.name).filter((name) => !isRoleColumn(name)),
  };
  const stops = await loadStops({ ...design, store: new DbStore(tx, studyId) });
  if (!stops) return [];
  const found = stops.all();
  if (found.length === 0) return [];
  const units = await tx
    .select({ id: units_.id, externalId: units_.externalId })
    .from(units_)
    .where(anyOf(units_.id, [...new Set(found.map((f) => f.unitId))]));
  const external = new Map(units.map((u) => [u.id, u.externalId]));
  return found.map((stop) => ({ ...stop, externalId: external.get(stop.unitId) ?? "" }));
}

/**
 * The coded units (by session) the coder wouldn't get now, the way the
 * study gives out units (contracts `unitAssigned`): `unit_assigned` false
 * in the data download.
 */
export async function unassignedUnits(tx: Db, studyId: number): Promise<{ sessionId: number; unitId: number }[]> {
  const assigned = unitAssigned({
    unitIds: await unitIds(tx, studyId, true),
    groups: await listSetGroups(tx, studyId, true),
    own: (await getDistribution(tx, studyId)).deployed?.mode === "own",
  });
  const coded = await rows<{ sessionId: number; unitId: number; coder: string; session: Record<string, string> }>(
    tx,
    sql`SELECT DISTINCT a.session_id AS "sessionId", a.unit_id AS "unitId", s.coder, s.session
      FROM annotation_values a JOIN coder_sessions s ON s.id = a.session_id
      WHERE a.study_id = ${studyId} AND a.unit_id IS NOT NULL
      ORDER BY "sessionId", "unitId"`,
  );
  return coded
    .filter((c) => !assigned(c.unitId, { coder: c.coder, groups: coderGroups(c.session) }))
    .map(({ sessionId, unitId }) => ({ sessionId, unitId }));
}

/** The export's manifest: its format, the study, when and by which release, and each file's rows. */
const manifestJson = (studyId: number, studyName: string, counts: Record<string, number>) =>
  JSON.stringify(
    {
      format: "annotinder-results-export",
      formatVersion: RESULTS_EXPORT_FORMAT_VERSION,
      study: { id: studyId, name: studyName },
      exported: new Date(),
      release: RELEASE,
      counts,
    },
    null,
    2,
  );

/** The zip's bytes as they are made, from the study's tables in one snapshot. */
async function* exportZip(
  tx: Db,
  studyId: number,
  studyName: string,
  { batch, details, unitData }: Required<ExportOptions>,
): AsyncGenerator<Uint8Array> {
  const zip = new JsonLinesZip();
  yield* zip.file("answers.jsonl", batches(tx, "export_answers", answersQuery(studyId, unitData), batch));
  yield* zip.file("units.jsonl", batches(tx, "export_units", unitsQuery(studyId, unitData), batch));
  yield* zip.file("sessions.jsonl", await sessionRows(tx, studyId, details));
  yield* zip.file("coders.jsonl", await coderRows(tx, studyId, details));
  yield* zip.file("design_versions.jsonl", await designVersionRows(tx, studyId));
  yield* zip.file("deployments.jsonl", await deploymentVersions(tx, studyId));
  yield* zip.file("sets.jsonl", await listSetGroups(tx, studyId, true));
  yield* zip.file("devices.jsonl", await deviceRows(tx, studyId));
  yield* zip.file("deletions.jsonl", await deletionRows(tx, studyId, details));
  yield* zip.file("stops.jsonl", await stoppedUnits(tx, studyId));
  yield* zip.file("unassigned.jsonl", await unassignedUnits(tx, studyId));
  // Last: a file without it (or with other counts) is incomplete
  yield* zip.end("manifest.json", manifestJson(studyId, studyName, zip.counts));
}

/** Where exports go: a folder per study. */
const EXPORTS = "exports";
const exportPrefix = (studyId: number) => `${EXPORTS}/${studyId}`;

/**
 * Removes the study's stored exports: after coders' data is deleted, answers
 * are reset or the study is deleted, a file made before holds what is gone,
 * and a download link handed out for it must stop working.
 */
export async function removeResultsExports(files: FileStore, studyId: number): Promise<void> {
  await files.removeAll(exportPrefix(studyId));
}

/** Removes the stored exports of studies that no longer exist (deleted while this server was down, or by another one). */
async function removeExportsOfDeletedStudies(db: Db, files: FileStore): Promise<void> {
  const folders = await files.list(EXPORTS);
  if (folders.length === 0) return;
  const existing = new Set((await db.select({ id: studies.id }).from(studies)).map((s) => `${EXPORTS}/${s.id}`));
  for (const folder of folders) if (!existing.has(folder)) await files.removeAll(folder);
}

/**
 * The study's raw export in `files`: the stored one if the study hasn't
 * changed since, else a new one (and the older ones removed). Without
 * `details` an export of its own, without coders' personal data; without
 * `unitData`, one without the units' data. Returns its key and size, and
 * the name to save it as.
 */
export async function ensureResultsExport(
  db: Db,
  files: FileStore,
  studyId: number,
  { batch = BATCH, details = true, unitData = true }: ExportOptions = {},
): Promise<{ key: string; size: number; filename: string }> {
  const [study] = await db.select({ name: studies.name }).from(studies).where(eq(studies.id, studyId));
  const name = study?.name ?? `study ${studyId}`;
  const filename = `${fileNamePart(name)}_results_${fileDate()}.zip`;
  const stamp = await exportStamp(db, studyId);
  const key = `${exportPrefix(studyId)}/${stamp}${details ? "" : "-pseudo-ids"}${unitData ? "" : "-no-units"}.zip`;
  const stored = await files.size(key);
  if (stored !== null) return { key, size: stored, filename };

  const { size } = await db.transaction(
    async (tx) => {
      // Every answer of a large study takes longer to write out than a request's statements may
      await withoutTimeLimits(tx);
      return files.put(key, exportZip(tx as unknown as Db, studyId, name, { batch, details, unitData }));
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
  for (const other of await files.list(exportPrefix(studyId))) if (other !== key) await files.remove(other);
  await removeExportsOfDeletedStudies(db, files);
  return { key, size, filename };
}
