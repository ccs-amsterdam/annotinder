import { createHash } from "node:crypto";
import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { sql } from "drizzle-orm";
import {
  AnnotationRowSchema,
  CoderProgressSchema,
  ResultsExportManifestSchema,
  ResultsExportSchema,
  StudyResponseSchema,
  UnitVersionSchema,
  type ApiScope,
} from "@annotinder/contracts";
import { createApiKey, ensureUser } from "../shared/accounts.js";
import { rows, type Db } from "../db/index.js";
import { createApp } from "../app.js";
import { DiskFileStore, fileToken } from "../shared/files.js";
import { ensureResultsExport, removeResultsExports } from "../shared/resultsExport.js";
import { emptyDb } from "./testDb.js";

// The raw results export (docs/api/researcher.md "exportResults"): a zip of JSON
// lines in the API's shapes, behind a short-lived link, reused while the
// study is unchanged.

let db: Db;
let app: ReturnType<typeof createApp>;
let files: DiskFileStore;
const secret = "test-secret";
const headers = { "content-type": "application/json", "x-dev-role": "ADMIN", "x-dev-email": "r@uni.nl" };

beforeEach(async () => {
  db = await emptyDb();
  files = new DiskFileStore(await mkdtemp(join(tmpdir(), "annotinder-test-")));
  app = createApp(db, { devMode: true, secret, files });
});

async function example(id: string): Promise<number> {
  const res = await app.request("/api/study/from-example", {
    method: "POST",
    headers,
    body: JSON.stringify({ example: id }),
  });
  return StudyResponseSchema.parse(await res.json()).id;
}

async function exportOf(studyId: number) {
  const res = await app.request(`/api/study/${studyId}/results/export`, { method: "POST", headers });
  expect(res.status).toBe(200);
  return ResultsExportSchema.parse(await res.json());
}

/** The export's files, by name; JSON lines as rows. */
async function download(url: string) {
  const res = await app.request(url);
  expect(res.status).toBe(200);
  expect(res.headers.get("content-disposition")).toMatch(/attachment; filename=".*_results_.*\.zip"/);
  const zip = unzipSync(new Uint8Array(await res.arrayBuffer()));
  const lines = (name: string) =>
    strFromU8(zip[name])
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as unknown);
  return {
    names: Object.keys(zip),
    lines,
    manifest: ResultsExportManifestSchema.parse(JSON.parse(strFromU8(zip["manifest.json"]))),
  };
}

describe("results export", () => {
  it("is a zip of JSON lines in the API's shapes, with a manifest counting them", async () => {
    const study = await example("swipe-sentiment");
    const { url, size } = await exportOf(study);
    expect(size).toBeGreaterThan(0);
    const { names, lines, manifest } = await download(url);
    expect(names.sort()).toEqual(
      [
        "answers.jsonl",
        "coders.jsonl",
        "deletions.jsonl",
        "deployments.jsonl",
        "design_versions.jsonl",
        "devices.jsonl",
        "manifest.json",
        "sessions.jsonl",
        "sets.jsonl",
        "stops.jsonl",
        "unassigned.jsonl",
        "units.jsonl",
      ].sort(),
    );
    for (const name of names.filter((n) => n.endsWith(".jsonl")))
      expect(lines(name)).toHaveLength(manifest.counts[name]);
    expect(manifest.counts["answers.jsonl"]).toBe(30);
    // Every coded unit is one its coder would get now
    expect(lines("unassigned.jsonl")).toEqual([]);
    expect(manifest).toMatchObject({ format: "annotinder-results-export", formatVersion: 4 });
    for (const row of lines("answers.jsonl")) AnnotationRowSchema.parse(row);
    for (const row of lines("units.jsonl")) UnitVersionSchema.parse(row);
    for (const row of lines("sessions.jsonl")) CoderProgressSchema.parse(row);
    // The study's coders by id with their pseudo-IDs, and their details: the download asks which to include
    const coders = lines("coders.jsonl") as { name: string }[];
    expect([...coders].sort((a, b) => a.name.localeCompare(b.name))).toEqual(
      ["anna", "bob", "carla"].map((name) => ({
        coder: expect.stringMatching(/^[2-9a-z]{8}$/),
        joinedBy: "invited",
        blockedAt: null,
        pseudoId: expect.any(String),
        name,
        email: `${name}@example.org`,
        emailVerifiedAt: null,
        participantId: null,
        urlDetails: {},
        personalUrlDetails: {},
        created: expect.any(String),
      })),
    );
    expect(lines("design_versions.jsonl")[0]).toMatchObject({ number: 1, items: expect.any(Array) });
    // The same as the paged answers API
    const api = (await (await app.request(`/api/study/${study}/annotations?limit=10000`, { headers })).json()) as {
      annotations: unknown[];
    };
    expect(lines("answers.jsonl").map((r) => (r as { id: number }).id)).toEqual(
      api.annotations.map((r) => (r as { id: number }).id),
    );
  });

  it("reads the answers in batches", async () => {
    const study = await example("swipe-sentiment");
    const { key } = await ensureResultsExport(db, files, study, { batch: 7 });
    const res = await app.request(`/api/files/${fileToken(secret, key, "x.zip", Date.now() + 60_000)}`);
    const zip = unzipSync(new Uint8Array(await res.arrayBuffer()));
    expect(strFromU8(zip["answers.jsonl"]).trim().split("\n")).toHaveLength(30);
  });

  it("is reused while the study is unchanged; a change makes a new one and removes the old", async () => {
    const study = await example("swipe-sentiment");
    const first = await ensureResultsExport(db, files, study);
    expect((await ensureResultsExport(db, files, study)).key).toBe(first.key);
    await db.execute(
      sql`UPDATE annotation_values SET updated = now() WHERE id = (SELECT min(id) FROM annotation_values WHERE study_id = ${study})`,
    );
    const second = await ensureResultsExport(db, files, study);
    expect(second.key).not.toBe(first.key);
    expect(await readdir(join(files.root, "exports", String(study)))).toEqual([second.key.split("/").at(-1)]);
  });

  it("deleting a coder's data or resetting answers removes the stored export: its link stops working", async () => {
    const study = await example("swipe-sentiment");
    const post = (path: string, body: object) =>
      app.request(`/api/study/${study}${path}`, { method: "POST", headers, body: JSON.stringify(body) });
    const sessions = await rows<{ id: number; variable: string }>(
      db,
      sql`SELECT session_id AS id, min(variable) AS variable FROM annotation_values
          WHERE study_id = ${study} AND unit_id IS NOT NULL GROUP BY session_id ORDER BY session_id`,
    );
    const stored = () => readdir(join(files.root, "exports", String(study))).catch(() => []);

    const beforeDeletion = await exportOf(study);
    expect((await app.request(beforeDeletion.url)).status).toBe(200);
    expect((await post("/coders/delete", { sessionIds: [Number(sessions[0]!.id)] })).status).toBe(200);
    expect(await stored()).toEqual([]);
    expect((await app.request(beforeDeletion.url)).status).toBe(404);

    const beforeReset = await exportOf(study);
    expect((await post("/annotations/reset", { variables: [sessions[1]!.variable] })).status).toBe(200);
    expect(await stored()).toEqual([]);
    expect((await app.request(beforeReset.url)).status).toBe(404);
  });

  it("removes the stored exports of studies that are gone when it makes one", async () => {
    const [gone, kept] = [await example("swipe-sentiment"), await example("swipe-sentiment")];
    await ensureResultsExport(db, files, gone);
    await db.execute(sql`DELETE FROM studies WHERE id = ${gone}`);
    await ensureResultsExport(db, files, kept);
    expect(await readdir(join(files.root, "exports"))).toEqual([String(kept)]);
    // What deleting a study calls
    await removeResultsExports(files, kept);
    expect(await readdir(join(files.root, "exports"))).toEqual([]);
  });

  it("has the coders' details for who may see them; a change of a name or an address makes a new file", async () => {
    const study = await example("swipe-sentiment");
    const emails = async () =>
      (await download((await exportOf(study)).url)).lines("coders.jsonl").map((c) => (c as { email?: string }).email);
    const given = ["anna@example.org", "bob@example.org", "carla@example.org"];
    expect((await emails()).filter(Boolean).sort()).toEqual(given);
    await db.execute(sql`UPDATE coders SET email = 'anna@uni.nl' WHERE study_id = ${study} AND name = 'anna'`);
    expect((await emails()).filter(Boolean).sort()).toEqual(["anna@uni.nl", ...given.slice(1)]);
    // When it was confirmed goes along, and makes a new file
    await db.execute(sql`UPDATE coders SET email_verified_at = now() WHERE study_id = ${study} AND name = 'anna'`);
    const confirmed = (await download((await exportOf(study)).url)).lines("coders.jsonl") as {
      emailVerifiedAt?: string | null;
    }[];
    expect(confirmed.filter((c) => c.emailVerifiedAt)).toHaveLength(1);
    // Without details: an export of its own, by id and pseudo-ID only
    const { key } = await ensureResultsExport(db, files, study, { details: false });
    const res = await app.request(`/api/files/${fileToken(secret, key, "x.zip", Date.now() + 60_000)}`);
    const zip = unzipSync(new Uint8Array(await res.arrayBuffer()));
    const coders = strFromU8(zip["coders.jsonl"])
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as object);
    for (const c of coders)
      expect(Object.keys(c).sort()).toEqual(["blockedAt", "coder", "created", "joinedBy", "pseudoId", "urlDetails"]);
  });

  it("has the units' data only for a key with units:read; without, their ids to join the answers", async () => {
    const study = await example("swipe-sentiment");
    const unitsWith = async (scopes: ApiScope[]) => {
      const { key } = await createApiKey(db, (await ensureUser(db, "r@uni.nl")).id, { label: "R", scopes });
      const res = await app.request(`/api/study/${study}/results/export`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}` },
      });
      expect(res.status, await res.clone().text()).toBe(200);
      return (await download(ResultsExportSchema.parse(await res.json()).url)).lines("units.jsonl") as Record<
        string,
        unknown
      >[];
    };
    const without = await unitsWith(["studies:read", "results:read"]);
    expect(without.length).toBeGreaterThan(0);
    for (const u of without)
      expect(Object.keys(u).sort()).toEqual(["created", "externalId", "hash", "id", "removed", "unitId"]);
    const withData = await unitsWith(["studies:read", "units:read", "results:read"]);
    expect(withData.map((u) => u.id)).toEqual(without.map((u) => u.id));
    for (const u of withData) expect(u.data).toHaveProperty("headline");
    // Answers only: no export
    const res = await app.request(`/api/study/${study}/results/export`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${(await createApiKey(db, (await ensureUser(db, "r@uni.nl")).id, { label: "R", scopes: ["studies:read", "units:read"] })).key}`,
      },
    });
    expect(res.status).toBe(403);
  });

  it("has spans' text, which quotes the unit, only for a key with units:read", async () => {
    const study = await example("actor-spans");
    const spansWith = async (scopes: ApiScope[]) => {
      const { key } = await createApiKey(db, (await ensureUser(db, "r@uni.nl")).id, { label: "R", scopes });
      const res = await app.request(`/api/study/${study}/results/export`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}` },
      });
      const rows = (await download(ResultsExportSchema.parse(await res.json()).url)).lines("answers.jsonl") as {
        value: { spans?: { slices: { offset: number; length: number; text: string }[] }[] };
      }[];
      return rows.flatMap((r) => (r.value.spans ?? []).flatMap((s) => s.slices));
    };
    const withText = await spansWith(["studies:read", "units:read", "results:read"]);
    expect(withText.length).toBeGreaterThan(0);
    expect(withText.every((sl) => sl.text.length > 0)).toBe(true);
    const without = await spansWith(["studies:read", "results:read"]);
    expect(without.map((sl) => [sl.offset, sl.length])).toEqual(withText.map((sl) => [sl.offset, sl.length]));
    expect(without.every((sl) => sl.text === "")).toBe(true);
  });

  it("has the address a session signed in with only with the details", async () => {
    const study = await example("swipe-sentiment");
    // The deployed design has its coders sign in
    await db.execute(
      sql`UPDATE design_versions SET session = jsonb_set(session, '{invite,link}', '"login"') WHERE study_id = ${study}`,
    );
    await db.execute(
      sql`UPDATE coder_sessions SET email = 'anna@uni.nl' WHERE id = (SELECT min(id) FROM coder_sessions WHERE study_id = ${study})`,
    );
    const emails = (lines: unknown[]) => lines.map((s) => (s as { email?: string }).email).filter(Boolean);
    expect(emails((await download((await exportOf(study)).url)).lines("sessions.jsonl"))).toEqual(["anna@uni.nl"]);
    const { key } = await ensureResultsExport(db, files, study, { details: false });
    const res = await app.request(`/api/files/${fileToken(secret, key, "x.zip", Date.now() + 60_000)}`);
    const sessions = strFromU8(unzipSync(new Uint8Array(await res.arrayBuffer()))["sessions.jsonl"]);
    expect(sessions).not.toContain("anna@uni.nl");
    expect(sessions).not.toContain('"email"');
  });

  it("the deletion log keeps the coder's id, and their participant id or only its hash as chosen", async () => {
    const study = await example("swipe-sentiment");
    const sessions = await rows<{ id: number }>(
      db,
      sql`SELECT id FROM coder_sessions WHERE study_id = ${study} ORDER BY id LIMIT 2`,
    );
    const [hashed, kept] = sessions.map((s) => Number(s.id));
    await db.execute(
      sql`INSERT INTO coders (study_id, coder, joined_by, pseudo_id, participant_id)
          VALUES (${study}, 'aaaa2222', 'participant_id', 'p1', 'Ann@Uni.nl'), (${study}, 'bbbb3333', 'participant_id', 'p2', 'P-7')`,
    );
    await db.execute(sql`UPDATE coder_sessions SET coder = 'aaaa2222' WHERE id = ${hashed}`);
    await db.execute(sql`UPDATE coder_sessions SET coder = 'bbbb3333' WHERE id = ${kept}`);
    const remove = (sessionIds: number[], participantIds: string) =>
      app.request(`/api/study/${study}/coders/delete`, {
        method: "POST",
        headers,
        body: JSON.stringify({ sessionIds, participantIds }),
      });
    expect((await remove([hashed!], "hash")).status).toBe(200);
    expect((await remove([kept!], "keep")).status).toBe(200);
    const log = (await (await app.request(`/api/study/${study}/coders/deletions`, { headers })).json()) as {
      deletions: { sessionId: number; coder: string; participantId: string | null; participantIdHash: string | null }[];
    };
    const logged = new Map(log.deletions.map((d) => [d.sessionId, d]));
    expect(logged.get(kept!)).toMatchObject({ coder: "bbbb3333", participantId: "P-7", participantIdHash: null });
    // The id exactly as stored, hashed: the panel's ids are found again, and the log names nobody
    expect(logged.get(hashed!)).toMatchObject({
      coder: "aaaa2222",
      participantId: null,
      participantIdHash: createHash("sha256").update("Ann@Uni.nl").digest("hex"),
    });
    expect(JSON.stringify(await db.execute(sql`SELECT * FROM session_deletions`))).not.toMatch(/ann@uni/i);
  });

  it("refuses expired, altered and unknown links, and studies the user can't read", async () => {
    const study = await example("swipe-sentiment");
    const { key } = await ensureResultsExport(db, files, study);
    const expired = fileToken(secret, key, "x.zip", Date.now() - 1);
    expect((await app.request(`/api/files/${expired}`)).status).toBe(404);
    const valid = fileToken(secret, key, "x.zip", Date.now() + 60_000);
    const [payload, signature] = valid.split(".");
    const other = Buffer.from(
      JSON.stringify({ key: "exports/999/x.zip", filename: "x.zip", expires: Date.now() + 60_000 }),
    ).toString("base64url");
    expect((await app.request(`/api/files/${other}.${signature}`)).status).toBe(404);
    expect((await app.request(`/api/files/${payload}.${signature}`)).status).toBe(200);
    expect(
      (await app.request(`/api/files/${fileToken("another-secret", key, "x.zip", Date.now() + 60_000)}`)).status,
    ).toBe(404);
    const stranger = { ...headers, "x-dev-role": "", "x-dev-email": "stranger@uni.nl" };
    expect(
      (await app.request(`/api/study/${study}/results/export`, { method: "POST", headers: stranger })).status,
    ).not.toBe(200);
  });
});
