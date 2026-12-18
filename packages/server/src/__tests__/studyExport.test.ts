import { createHash } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import { beforeEach, describe, expect, it } from "vitest";
import { getTableConfig, type PgTable } from "drizzle-orm/pg-core";
import { is } from "drizzle-orm";
import { PgTable as PgTableClass } from "drizzle-orm/pg-core";
import {
  StudyResponseSchema,
  type AnnotationRow,
  type CoderProgress,
  type CoderResponse,
  type DesignVersion,
  type DesignVersionMeta,
} from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import * as schema from "../db/schema/index.js";
import { createApp } from "../app.js";
import { listExamples } from "../examples.js";
import { createApiKey, ensureUser, setServerRole } from "../shared/accounts.js";
import { EXPORTED_TABLES, NOT_EXPORTED, exportStudy } from "../shared/studyExport.js";
import { emptyDb, query } from "./testDb.js";

// Study exports (shared/studyExport.ts): the whole study, coders and answers
// included, exported and imported as a new study with new ids.

let db: Db;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  db = await emptyDb();
  app = createApp(db, { devMode: true });
});

const headers = {
  "content-type": "application/json",
  "x-dev-role": "ADMIN",
  "x-dev-email": "r@uni.nl",
  "x-dev-account-role": "researcher",
};
const call = (path: string, init: RequestInit = {}) =>
  app.request(path, { ...init, headers: { ...headers, ...(init.headers as Record<string, string>) } });
const json = async <T>(path: string): Promise<T> => (await (await call(path)).json()) as T;

async function exampleStudy(example = "swipe-sentiment"): Promise<number> {
  const res = await call("/api/study/from-example", { method: "POST", body: JSON.stringify({ example }) });
  return StudyResponseSchema.parse(await res.json()).id;
}

async function exported(studyId: number): Promise<Buffer> {
  const res = await call(`/api/study/${studyId}/export`);
  expect(res.status, await res.clone().text()).toBe(200);
  expect(res.headers.get("content-disposition")).toMatch(/\.annotinder\.gz"$/);
  return Buffer.from(await res.arrayBuffer());
}

async function imported(bytes: Buffer, query = ""): Promise<Response> {
  return call(`/api/study/import${query}`, {
    method: "POST",
    body: new Uint8Array(bytes),
    headers: { "content-type": "application/octet-stream" },
  });
}

type ExportRow = { table: string; row: Record<string, unknown> };

/** An export file taken apart: its manifest and its rows. */
function unpacked(bytes: Buffer): { manifest: Record<string, unknown>; rows: ExportRow[] } {
  const [first, ...rest] = gunzipSync(bytes).toString("utf8").trim().split("\n");
  return {
    manifest: JSON.parse(first!) as Record<string, unknown>,
    rows: rest.map((line) => JSON.parse(line) as ExportRow),
  };
}

/** An export file put together again. */
const packed = (manifest: object, rows: ExportRow[]) =>
  gzipSync(Buffer.from([manifest, ...rows].map((line) => JSON.stringify(line)).join("\n") + "\n"));

const rowsOf = (rows: ExportRow[], table: string) => rows.filter((r) => r.table === table).map((r) => r.row);

/** How far the sequences of the tables an import fills have come. */
const sequences = (database: Db) =>
  query(
    database,
    `SELECT sequencename, last_value FROM pg_sequences
     WHERE sequencename ~ '^(studies|units|unit_values|design_versions|links|coder_sessions|annotation_values)_id_seq$'
     ORDER BY sequencename`,
  );

/** Everything a study holds, by what people see (external ids, positions), not by database ids. */
async function contents(studyId: number) {
  const units = (
    await json<{ units: { id: number; externalId: string; data: unknown }[] }>(
      `/api/study/${studyId}/units/page?offset=0&limit=200`,
    )
  ).units;
  const unitIds = new Map(units.map((u) => [u.id, u.externalId]));
  const sets = await json<{ name: string; sets: { name: string; unitIds: number[] }[] }[]>(
    `/api/study/${studyId}/sets`,
  );
  const { versions } = await json<{ versions: DesignVersionMeta[] }>(`/api/study/${studyId}/design`);
  const versionIndex = new Map(versions.map((v, i) => [v.id, i]));
  const designs = await Promise.all(versions.map((v) => json<DesignVersion>(`/api/study/${studyId}/design/${v.id}`)));
  const deployment = await json<{ designVersionId: number; version: number; active: boolean } | null>(
    `/api/study/${studyId}/deployment`,
  );
  const { links } = await json<{
    links: { label: string; uses: number; secret: string }[];
  }>(`/api/study/${studyId}/links`);
  const { sessions: coders } = await json<{ sessions: CoderProgress[] }>(`/api/study/${studyId}/sessions`);
  const coderList = (await json<{ coders: CoderResponse[] }>(`/api/study/${studyId}/coders`)).coders;
  const coderIndex = new Map(coders.map((c, i) => [c.id, i]));
  const answers = (await json<{ annotations: AnnotationRow[] }>(`/api/study/${studyId}/annotations?limit=10000`))
    .annotations;
  const study = await json<Record<string, unknown>>(`/api/study/${studyId}`);
  return {
    study: { name: study.name, reopenMinutes: study.reopenMinutes, origin: study.origin },
    units: units.map((u) => [u.externalId, u.data]),
    sets: sets.map((g) => [g.name, g.sets.map((s) => [s.name, s.unitIds.map((id) => unitIds.get(id))])]),
    designs: designs.map((d) => ({
      items: d.items,
      session: d.session,
      units: d.units,
      public: d.public,
      note: d.note,
    })),
    deployment: deployment && {
      design: versionIndex.get(deployment.designVersionId),
      version: deployment.version,
      active: deployment.active,
    },
    links: links.map((l) => ({ label: l.label, uses: l.uses })),
    coders: coders.map((c) => ({ ...c, id: undefined, link: undefined, linkId: undefined, lastActive: undefined })),
    coderList: coderList.map((c) => ({ ...c, id: undefined, lastActive: undefined })),
    answers: answers.map((a) => ({
      coder: coderIndex.get(a.sessionId),
      unit: a.unitId === null ? null : unitIds.get(a.unitId),
      design: a.designVersionId === null ? null : versionIndex.get(a.designVersionId),
      variable: a.variable,
      value: a.value,
    })),
  };
}

// Each import starts an in-memory database (a second or two): more time than most tests
describe("study exports", { timeout: 60_000 }, () => {
  it("an export imports as a new study: units, sets, design versions, deployment, links, coders and answers", async () => {
    const original = await exampleStudy();
    // A coder's address, confirmed by their sign-in
    await query(
      db,
      `UPDATE coders SET email = 'anna@uni.nl', email_verified_at = '2026-11-03T09:00:00Z'
       WHERE coder = (SELECT min(coder) FROM coders WHERE study_id = $1 AND joined_by = 'invited')`,
      [original],
    );
    const bytes = await exported(original);
    const res = await imported(bytes, "?name=Moved");
    expect(res.status, await res.clone().text()).toBe(201);
    const copy = StudyResponseSchema.parse(await res.json());
    expect(copy.id).not.toBe(original);
    expect(copy.name).toBe("Moved");

    const before = await contents(original);
    const after = await contents(copy.id);
    expect(after.answers.length).toBeGreaterThan(0);
    expect({ ...after, study: { ...after.study, name: before.study.name } }).toEqual(before);
    const addresses = (id: number) =>
      query(db, "SELECT coder, email, email_verified_at FROM coders WHERE study_id = $1 ORDER BY coder", [id]);
    expect(await addresses(copy.id)).toEqual(await addresses(original));
    expect((await addresses(copy.id)).filter((c) => c.email_verified_at !== null)).toHaveLength(1);
    // Coders are linked to the logins of their addresses here
    const logins = await query<{ email: string; login: string | null }>(
      db,
      "SELECT c.email, u.email AS login FROM coders c LEFT JOIN users u ON u.id = c.user_id WHERE c.study_id = $1 AND c.email IS NOT NULL",
      [copy.id],
    );
    expect(logins.length).toBeGreaterThan(0);
    expect(logins.filter((c) => c.login !== c.email)).toEqual([]);
    // Links are this server's: new secrets
    const secrets = async (id: number) =>
      (await json<{ links: { secret: string }[] }>(`/api/study/${id}/links`)).links.map((l) => l.secret);
    const [old, made] = [await secrets(original), await secrets(copy.id)];
    expect(made.filter((s) => old.includes(s))).toEqual([]);
    // And its own public id: the copy's coder links are not the original's
    const publicIds = await query<{ public_id: string }>(db, "SELECT public_id FROM studies WHERE id IN ($1, $2)", [
      original,
      copy.id,
    ]);
    expect(new Set(publicIds.map((s) => s.public_id)).size).toBe(2);
    expect(copy.publicId).toMatch(/^[a-z0-9]{12}$/);
    // The importer owns it (development headers: no study roles), and the codings are derived again
    const [row] = await query<{ owner_id: number | null }>(db, "SELECT owner_id FROM studies WHERE id = $1", [copy.id]);
    expect(row!.owner_id).not.toBeNull();
    // The copy can be coded and exported again
    expect((await exported(copy.id)).length).toBeGreaterThan(0);
  });

  it("without coders: the study, its units and design, and no coders, answers or link uses", async () => {
    const original = await exampleStudy();
    const res = await imported(await exported(original), "?coders=false");
    expect(res.status).toBe(201);
    const copy = await contents(StudyResponseSchema.parse(await res.json()).id);
    const before = await contents(original);
    expect(copy.coders).toEqual([]);
    expect(copy.answers).toEqual([]);
    // The coders who sign in come along (the units' coder_set names them), without what they did
    expect(copy.coderList.map((c) => [c.coder, c.joinedBy, c.assigned, c.done, c.sessions])).toEqual(
      before.coderList.map((c) => [c.coder, c.joinedBy, c.assigned, 0, 0]),
    );
    expect(copy.sets).toEqual(before.sets);
    expect(copy.units).toEqual(before.units);
    expect(copy.designs).toEqual(before.designs);
    expect(copy.links.map((l) => l.uses)).toEqual(before.links.map(() => 0));
  });

  it("takes the scopes API keys may use along, but not the AI policy users here allowed", async () => {
    const studyId = await exampleStudy();
    const settings = {
      keyScopes: ["studies:read", "results:read"],
      ai: { level: "deploy", data: ["results"] },
      confirmed: ["deploy", "results"],
    };
    const put = await call(`/api/study/${studyId}/key-settings`, { method: "PUT", body: JSON.stringify(settings) });
    expect((await put.json()) as object).toMatchObject({ aiConsents: [{ by: "r@uni.nl" }, { by: "r@uni.nl" }] });
    const bytes = await exported(studyId);
    const { rows } = unpacked(bytes);
    const [study] = rowsOf(rows, "studies");
    expect(study).toMatchObject({ key_scopes: settings.keyScopes, ai_level: "design", ai_data: [] });
    expect(rows.some((r) => r.table === "study_ai_consents")).toBe(false);
    const res = await imported(bytes);
    expect(res.status, await res.clone().text()).toBe(201);
    const { id } = StudyResponseSchema.parse(await res.json());
    expect(await json(`/api/study/${id}/key-settings`)).toEqual({
      keyScopes: settings.keyScopes,
      ai: { level: "design", data: [] },
      aiConsents: [],
    });
  });

  it("keeps the deployed Coders setup apart from the draft", async () => {
    const studyId = await exampleStudy();
    const saved = await call(`/api/study/${studyId}`, {
      method: "PUT",
      body: JSON.stringify({ name: "Draft setup", maxCoders: 7 }),
    });
    expect(saved.status, await saved.clone().text()).toBe(200);
    const res = await imported(await exported(studyId));
    expect(res.status, await res.clone().text()).toBe(201);
    const { id, maxCoders } = StudyResponseSchema.parse(await res.json());
    expect(maxCoders).toBe(7);
    const deployment = await json<{ setup: { maxCoders: number | null } }>(`/api/study/${id}/deployment`);
    expect(deployment.setup.maxCoders).toBeNull();
    expect(await json(`/api/study/${id}/deployment/pending`)).toMatchObject({ distribution: true });
  });

  it("an export from an earlier migration is migrated on import", async () => {
    const { manifest, rows } = unpacked(await exported(await exampleStudy()));
    // As if exported by 0.9.0 (its last migration, 0001): the migrations since run on its rows
    expect((manifest.migration as { idx: number }).idx).toBe(19);
    const older = rows.map(({ table, row }, i) => {
      // Before keys had limits in a study, and studies an AI policy and their own security
      if (table === "studies") {
        const {
          key_scopes,
          ai_level,
          ai_data,
          step_up,
          second_factor,
          kind,
          max_coders,
          participant_param,
          contact_user_id,
          show_contact,
          group_balance,
          ...rest
        } = row;
        void [key_scopes, ai_level, ai_data, step_up, second_factor, max_coders, participant_param];
        void [contact_user_id, show_contact, group_balance];
        // A study had a kind of coders
        return { table, row: { ...rest, coder_kind: kind === "team" ? "expert" : "crowd" } };
      }
      // Before the study had a history
      if (table === "study_changes") return null;
      // Before who deployed was recorded
      if (table === "deployment_versions") {
        const { deployed_by, deployed_via, api_key_id, ...rest } = row;
        void [deployed_by, deployed_via, api_key_id];
        return { table, row: rest };
      }
      // Before a study had one link, and a link a way of getting units
      if (table === "links") {
        const { distribution, ...rest } = row;
        void distribution;
        return { table, row: { ...rest, params: {}, link_key: "[]" } };
      }
      if (table !== "coders") return { table, row };
      // Before coders had names, pseudo-IDs, confirmed addresses, block messages and details from the link
      const { pseudo_id, name, participant_id, email_verified_at, block_message, url_details, ...rest } = row;
      void [pseudo_id, participant_id, email_verified_at, block_message, url_details];
      return {
        table,
        row: { ...rest, id: i + 1, coder: name, kind: row.joined_by === "invited" ? "expert" : "crowd" },
      };
    });
    const kept = older.filter((r) => r !== null);
    const sessions = kept.filter((r) => r.table === "coder_sessions");
    const names = new Map(rows.filter((r) => r.table === "coders").map((r) => [r.row.coder, r.row.name]));
    for (const s of sessions) s.row = { ...s.row, coder: names.get(s.row.coder) };
    const migration = { idx: 1, tag: "0001_seed" };
    const res = await imported(packed({ ...manifest, migration }, kept));
    expect(res.status, await res.clone().text()).toBe(201);
    // Their ids were their names; now those are their names too, and they have pseudo-IDs
    const { id, security, kind } = StudyResponseSchema.parse(await res.json());
    // Its experts are a team
    expect(kind).toBe("team");
    // A study made before security per study keeps needing a recent login
    expect(security).toEqual({ stepUp: true, secondFactor: false });
    const coders = await query<{ coder: string; name: string; pseudoId: string }>(
      db,
      `SELECT coder, name, pseudo_id AS "pseudoId" FROM coders WHERE study_id = $1`,
      [id],
    );
    expect(coders.map((c) => c.coder).sort()).toEqual([...names.values()].sort());
    for (const c of coders) expect([c.name, c.pseudoId]).toEqual([c.coder, expect.any(String)]);
  });

  it("refuses what isn't an export, or comes from a newer or unknown database", async () => {
    const bytes = await exported(await exampleStudy());
    const [first, ...rest] = gunzipSync(bytes).toString("utf8").trim().split("\n");
    const manifest = JSON.parse(first!) as Record<string, unknown>;
    const remade = (m: object) => gzipSync(Buffer.from([JSON.stringify(m), ...rest].join("\n")));
    const refusal = async (body: Buffer) => {
      const res = await imported(body);
      return [res.status, ((await res.json()) as { error: string }).error];
    };
    expect(await refusal(Buffer.from("not gzip"))).toEqual([400, expect.stringContaining("can't be unpacked")]);
    expect(await refusal(gzipSync(Buffer.from('{"hello":1}')))).toEqual([400, "This isn't a study export"]);
    expect(await refusal(remade({ ...manifest, formatVersion: 9, client: { release: "9.0.0", commit: "x" } }))).toEqual(
      [400, expect.stringContaining("newer AnnoTinder (9.0.0)")],
    );
    expect(await refusal(remade({ ...manifest, migration: { idx: 99, tag: "0099_future" } }))).toEqual([
      400,
      expect.stringContaining("newer AnnoTinder"),
    ]);
    expect(await refusal(remade({ ...manifest, migration: { idx: 0, tag: "0000_other" } }))).toEqual([
      400,
      expect.stringContaining("doesn't know"),
    ]);
    expect((await query<{ n: number }>(db, "SELECT count(*)::int AS n FROM studies"))[0]!.n).toBe(1);
  });

  it("refuses an export whose deployed design, design versions or settings wouldn't pass a save or a deploy", async () => {
    const { manifest, rows } = unpacked(await exported(await exampleStudy()));
    const deployedId = rowsOf(rows, "deployments")[0]!.design_version_id;
    /** The export with one row changed. */
    const changed = (table: string, pick: (row: Record<string, unknown>) => boolean, change: object) =>
      packed(
        manifest,
        rows.map((r) => (r.table === table && pick(r.row) ? { table, row: { ...r.row, ...change } } : r)),
      );
    const refusal = async (body: Buffer) => {
      const res = await imported(body);
      return [res.status, await res.json()];
    };
    // The deployed design: what deploying checks
    expect(
      await refusal(
        changed("design_versions", (v) => v.id === deployedId, { items: [{ type: "nonsense", name: "q" }] }),
      ),
    ).toEqual([400, expect.objectContaining({ code: "export_invalid", error: expect.stringContaining("deployed") })]);
    expect(await refusal(changed("design_versions", (v) => v.id === deployedId, { units: { fields: [] } }))).toEqual([
      400,
      expect.objectContaining({ issues: [expect.objectContaining({ message: expect.stringContaining("declare") })] }),
    ]);
    // Any design version: what saving checks (here a URL parameter's pattern)
    expect(
      await refusal(changed("design_versions", () => true, { session: { urlParams: [{ name: "p", pattern: "(" }] } })),
    ).toEqual([400, expect.objectContaining({ code: "export_invalid", error: expect.stringContaining("design") })]);
    // The study's settings: a redirect URL is a web address
    expect(await refusal(changed("studies", () => true, { redirect_urls: { panel: "javascript:alert(1)" } }))).toEqual([
      400,
      expect.objectContaining({ code: "export_invalid", error: expect.stringContaining("settings") }),
    ]);
    // Who the coders are: a team or a crowd
    expect(rowsOf(rows, "studies")[0]!.kind).toBe("team");
    expect(await refusal(changed("studies", () => true, { kind: "experts" }))).toEqual([
      400,
      expect.objectContaining({ code: "export_invalid" }),
    ]);
    expect(await refusal(changed("studies", () => true, { participant_param: { param: 3 } }))).toEqual([
      400,
      expect.objectContaining({ code: "export_invalid", error: expect.stringContaining("settings") }),
    ]);
    // A line that isn't a row, and a row that doesn't fit its table
    const damaged = gzipSync(Buffer.from([JSON.stringify(manifest), '{"table":"units"}', ""].join("\n")));
    expect(await refusal(damaged)).toEqual([400, expect.objectContaining({ code: "export_invalid" })]);
    expect(await refusal(changed("units", () => true, { external_id: null }))).toEqual([
      400,
      expect.objectContaining({ code: "export_invalid", error: expect.stringContaining("units") }),
    ]);
    expect((await query<{ n: number }>(db, "SELECT count(*)::int AS n FROM studies"))[0]!.n).toBe(1);
  });

  it(
    "an import over a limit is refused before it takes ids: the sequences stay where they were",
    { timeout: 180_000 },
    async () => {
      const bytes = await exported(await exampleStudy());
      const { rows } = unpacked(bytes);
      const before = await sequences(db);
      const refusedWith = async (limits: object) => {
        await query(db, "UPDATE users SET limits = $1::jsonb WHERE email = 'r@uni.nl'", [JSON.stringify(limits)]);
        const res = await imported(bytes);
        return [res.status, ((await res.json()) as { code?: string }).code];
      };
      expect(await refusedWith({ unitsPerStudy: 1 })).toEqual([403, "limit_reached"]);
      // The owner's units in all studies: those of the first study count
      expect(await refusedWith({ units: rowsOf(rows, "units").length + 1 })).toEqual([403, "limit_reached"]);
      expect(await refusedWith({ codersPerStudy: 0 })).toEqual([403, "limit_reached"]);
      expect(await refusedWith({ answersPerStudy: 1 })).toEqual([403, "limit_reached"]);
      expect(await sequences(db)).toEqual(before);
      // A unit or an answer larger than this server takes
      await query(db, "UPDATE users SET limits = '{}'::jsonb");
      await query(db, "UPDATE server_settings SET answer_bytes = 1");
      expect((await imported(bytes)).status).toBe(403);
      await query(db, "UPDATE server_settings SET answer_bytes = 65536, unit_bytes = 1");
      expect((await imported(bytes)).status).toBe(403);
      expect(await sequences(db)).toEqual(before);
    },
  );

  it("a loop that takes an earlier loop's units keeps its unit list: the ids in a session's JSON are renumbered", async () => {
    const original = await exampleStudy();
    const { manifest, rows } = unpacked(await exported(original));
    const units = rowsOf(rows, "units");
    const [first, second] = [units[1]!, units[0]!];
    const session = rowsOf(rows, "coder_sessions")[0]!;
    const withList = rows.map((r) =>
      r.table === "coder_sessions" && r.row.id === session.id
        ? {
            table: r.table,
            row: {
              ...r.row,
              assignments: { again: { at: 1, units: [first.id, second.id, 999_999] } },
              ended: { reason: "quit", at: "2026-01-01T00:00:00.000Z", unit: { loop: "again", id: first.id } },
            },
          }
        : r,
    );
    // Other units before it, so the copy's unit ids differ from the original's
    await exampleStudy();
    const res = await imported(packed(manifest, withList));
    expect(res.status, await res.clone().text()).toBe(201);
    const copy = StudyResponseSchema.parse(await res.json()).id;
    const [moved] = await query<{ listed: string[]; ended: string; ids: number[] }>(
      db,
      `SELECT ARRAY(SELECT u.external_id FROM jsonb_array_elements_text(s.assignments->'again'->'units') WITH ORDINALITY AS l(id, n)
                    JOIN units u ON u.id = l.id::bigint AND u.study_id = s.study_id ORDER BY l.n) AS listed,
              (SELECT u.external_id FROM units u WHERE u.id = (s.ended->'unit'->>'id')::bigint AND u.study_id = s.study_id) AS ended,
              ARRAY(SELECT jsonb_array_elements_text(s.assignments->'again'->'units')::int) AS ids
       FROM coder_sessions s WHERE s.study_id = $1 AND s.assignments ? 'again'`,
      [copy],
    );
    // The same units in the same order (the unit the export doesn't have is left out), under new ids
    expect(moved!.listed).toEqual([first.external_id, second.external_id]);
    expect(moved!.ended).toBe(first.external_id);
    expect(moved!.ids).not.toEqual([first.id, second.id]);
  });

  it("without coders, the coders who joined by the link stay behind", async () => {
    const original = await exampleStudy("simple-survey");
    const before = await contents(original);
    expect(before.coderList.map((c) => c.joinedBy)).toContain("public");
    const res = await imported(await exported(original), "?coders=false");
    expect(res.status, await res.clone().text()).toBe(201);
    expect((await contents(StudyResponseSchema.parse(await res.json()).id)).coderList).toEqual([]);
  });

  it("refuses an export whose session has a coder the export doesn't have", async () => {
    const { manifest, rows } = unpacked(await exported(await exampleStudy()));
    const coded = rowsOf(rows, "coder_sessions")[0]!.coder;
    const without = rows.filter((r) => !(r.table === "coders" && r.row.coder === coded));
    const tables = (manifest.tables as { name: string; rows: number }[]).map((t) =>
      t.name === "coders" ? { ...t, rows: t.rows - 1 } : t,
    );
    const res = await imported(packed({ ...manifest, tables }, without));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      code: "export_invalid",
      error: expect.stringContaining("rows of coder_sessions don't fit the table"),
    });
  });

  it("continue links stay behind; a device's keys go along as one device, a removed device without a key", async () => {
    const study = await exampleStudy();
    const [session] = await query<{ id: number }>(db, "SELECT min(id) AS id FROM coder_sessions WHERE study_id = $1", [
      study,
    ]);
    await query(db, "UPDATE coder_sessions SET continue_key = 'secret-key' WHERE id = $1", [session!.id]);
    const [first] = await query<{ id: number }>(
      db,
      "INSERT INTO session_devices (study_id, session_id, key_hash) VALUES ($1, $2, 'one') RETURNING id",
      [study, session!.id],
    );
    await query(
      db,
      `INSERT INTO session_devices (study_id, session_id, key_hash, same_device_as)
       VALUES ($1, $2, 'two', $3), ($1, $2, NULL, NULL)`,
      [study, session!.id, first!.id],
    );
    const bytes = await exported(study);
    expect(rowsOf(unpacked(bytes).rows, "coder_sessions").every((s) => s.continue_key === null)).toBe(true);

    const res = await imported(bytes);
    expect(res.status, await res.clone().text()).toBe(201);
    const copy = StudyResponseSchema.parse(await res.json());
    const devices = await query<{ id: number; key_hash: string | null; same_device_as: number | null }>(
      db,
      "SELECT id, key_hash, same_device_as FROM session_devices WHERE study_id = $1 ORDER BY id DESC LIMIT 3",
      [copy.id],
    );
    const [removed, second, own] = devices;
    expect(removed!.key_hash).toBeNull();
    expect(second!.same_device_as).toBe(own!.id);
    expect([own!.key_hash, second!.key_hash]).not.toContain("one");
  });

  it("keeps which sessions a researcher coded", async () => {
    const study = await exampleStudy();
    const [session] = await query<{ id: number }>(db, "SELECT min(id) AS id FROM coder_sessions WHERE study_id = $1", [
      study,
    ]);
    await query(db, "UPDATE coder_sessions SET researcher = true WHERE id = $1", [session!.id]);
    const res = await imported(await exported(study));
    expect(res.status, await res.clone().text()).toBe(201);
    const copy = StudyResponseSchema.parse(await res.json());
    const marked = async (id: number) =>
      (
        await query<{ researcher: boolean }>(
          db,
          "SELECT researcher FROM coder_sessions WHERE study_id = $1 ORDER BY id",
          [id],
        )
      ).map((s) => s.researcher);
    expect(await marked(copy.id)).toEqual(await marked(study));
    expect(await marked(copy.id)).toContain(true);
  });

  it("keeps the coders as they are; the addresses coders signed in with only of coders who sign in", async () => {
    const study = await exampleStudy();
    await query(db, "UPDATE coder_sessions SET email = 'coder' || id || '@uni.nl' WHERE study_id = $1", [study]);
    await query(db, "UPDATE coders SET email = 'coder' || coder || '@uni.nl' WHERE study_id = $1", [study]);
    const rowsOfTable = async (table: string) => rowsOf(unpacked(await exported(study)).rows, table);
    // The researchers' coders go along whole: names, the addresses they gave, pseudo-IDs
    const coders = await rowsOfTable("coders");
    expect(coders.length).toBeGreaterThan(0);
    for (const c of coders) expect(String(c.email)).toMatch(/^coder\w+@uni\.nl$/);
    expect(coders.map((c) => c.name)).toContain("anna");
    // Coders who sign in: the addresses their sessions have go along
    expect((await rowsOfTable("coder_sessions")).every((s) => /^coder\d+@uni\.nl$/.test(String(s.email)))).toBe(true);
    // The session of a coder who joined by the link has no address to take along
    await query(
      db,
      "UPDATE coders SET joined_by = 'public', name = NULL, email = NULL, user_id = NULL WHERE study_id = $1",
      [study],
    );
    expect((await rowsOfTable("coder_sessions")).every((s) => s.email === null)).toBe(true);
  });

  it.each(listExamples().map((e) => e.id))("the %s example is exported and imported as the same study", async (id) => {
    const study = await exampleStudy(id);
    const res = await imported(await exported(study));
    expect(res.status, await res.clone().text()).toBe(201);
    const copy = StudyResponseSchema.parse(await res.json());
    expect(await contents(copy.id)).toEqual(await contents(study));
  });

  it("an export read in small pages holds the same rows, each once", async () => {
    const study = await exampleStudy();
    const whole = unpacked((await exportStudy(db, study)).bytes);
    const paged = unpacked((await exportStudy(db, study, 3)).bytes);
    expect(paged.rows.length).toBeGreaterThan(30);
    expect(paged.rows).toEqual(whole.rows);
    const counted = whole.manifest.tables as { name: string; rows: number }[];
    expect(paged.manifest.tables).toEqual(counted);
    expect(counted.map((t) => t.rows)).toEqual(counted.map((t) => rowsOf(whole.rows, t.name).length));
  });

  it("at size: a study of 50,000 rows is imported and exported again", { timeout: 180_000 }, async () => {
    const { manifest, rows } = unpacked(await exported(await exampleStudy()));
    const studyId = rowsOf(rows, "studies")[0]!.id;
    const fieldId = rowsOf(rows, "unit_field_names")[0]!.id;
    const added: ExportRow[] = [];
    const UNITS = 16_500;
    for (let i = 0; i < UNITS; i++) {
      const id = 1_000_000 + i;
      const value = `A text of unit ${i} that is long enough to look like one`;
      const hash = "\\x" + createHash("sha256").update(JSON.stringify(value)).digest("hex");
      added.push({
        table: "units",
        row: { id, study_id: studyId, external_id: `big-${i}`, in_draft: true, coded: false },
      });
      added.push({ table: "unit_values", row: { id, study_id: studyId, hash, value } });
      added.push({ table: "unit_draft", row: { unit_id: id, field_id: fieldId, value_id: id } });
    }
    const big = packed(manifest, [...rows, ...added]);
    const started = Date.now();
    const res = await imported(big);
    const importTook = Date.now() - started;
    expect(res.status, await res.clone().text()).toBe(201);
    const copy = StudyResponseSchema.parse(await res.json()).id;
    const exportStarted = Date.now();
    const again = unpacked(await exported(copy));
    const exportTook = Date.now() - exportStarted;
    // And the import's own entry in the study's history
    expect(again.rows.length).toBe(rows.length + added.length + 1);
    expect(rowsOf(again.rows, "study_changes").map((r) => r.what)).toContain("study_imported");
    expect(rowsOf(again.rows, "unit_draft").length).toBe(rowsOf(rows, "unit_draft").length + UNITS);
    // Linear in the rows: seconds, where a quadratic import took most of a minute at this size. Timed only
    // when asked (ANNOTINDER_TIMING_TESTS=1): a loaded machine or CI runner would fail it for no reason.
    if (process.env.ANNOTINDER_TIMING_TESTS) {
      expect(importTook).toBeLessThan(15_000);
      expect(exportTook).toBeLessThan(10_000);
    }
  });

  it("exporting is a study ADMIN's sensitive action: never with an API key", async () => {
    const study = await exampleStudy();
    const writer = await call(`/api/study/${study}/export`, { headers: { "x-dev-role": "WRITE" } });
    expect(writer.status).toBe(403);
    // An API key of the study's ADMIN
    const user = await ensureUser(db, "key@uni.nl");
    await setServerRole(db, user.id, "researcher");
    await query(db, "INSERT INTO roles (role, study_id, user_id) VALUES ('ADMIN', $1, $2)", [study, user.id]);
    const { key } = await createApiKey(db, user.id, { label: "script" });
    const res = await app.request(`/api/study/${study}/export`, { headers: { authorization: `Bearer ${key}` } });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ code: "not_with_api_key" });
  });

  it("every table that holds a study's data is exported, or deliberately left out", () => {
    const tables = (Object.values(schema) as unknown[]).filter((t): t is PgTable => is(t, PgTableClass));
    const listed = new Set([...EXPORTED_TABLES, ...NOT_EXPORTED]);
    const studyTables = new Set<PgTable>([schema.studies]);
    // A study's tables: those that refer to a study's table (repeat until nothing is added)
    for (let added = true; added;) {
      added = false;
      for (const table of tables) {
        if (studyTables.has(table)) continue;
        const refs = getTableConfig(table).foreignKeys.map((fk) => fk.reference().foreignTable);
        if (refs.some((r) => studyTables.has(r))) {
          studyTables.add(table);
          added = true;
        }
      }
    }
    const missing = [...studyTables].filter((t) => !listed.has(t)).map((t) => getTableConfig(t).name);
    expect(missing).toEqual([]);
  });
});
