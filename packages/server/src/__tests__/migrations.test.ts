import { mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate as runMigrations } from "drizzle-orm/pglite/migrator";
import { DESIGN_FORMAT_VERSION } from "@annotinder/contracts";
import { describe, expect, it } from "vitest";
import { migrationsFolder, onPglite, openPglite } from "../db/index.js";
import { upgradeDatabase } from "../db/upgrade.js";
import { DATA_STEPS } from "../db/dataSteps.js";
import { query } from "./testDb.js";

/** Runs a migration's statements (`migrations/<tag>.sql`). */
async function migrate(db: PGlite, tag: string): Promise<void> {
  const text = readFileSync(join(migrationsFolder, `${tag}.sql`), "utf8");
  for (const statement of text.split("--> statement-breakpoint")) if (statement.trim()) await db.exec(statement);
}

/** A database as 0.9.0 left it (its migrations `0000` and `0001`). */
async function at090(): Promise<PGlite> {
  const db = await PGlite.create();
  for (const tag of ["0000_init", "0001_seed"]) await migrate(db, tag);
  return db;
}

/** The migration from 0.9.0 to 0.10.0. */
const TO_0_10 = "0002_release_0_10";

/**
 * The migrations folder of 0.9.0: its two migrations at the times its journal gave them,
 * `0000_init` with `studies.coder_kind NOT NULL DEFAULT 'crowd'` (as 0.9.0 had it).
 */
function folder090(): string {
  const dir = mkdtempSync(join(tmpdir(), "migrations-0.9-"));
  mkdirSync(join(dir, "meta"));
  const journal = JSON.parse(readFileSync(join(migrationsFolder, "meta", "_journal.json"), "utf8")) as {
    entries: { tag: string }[];
  };
  writeFileSync(
    join(dir, "meta", "_journal.json"),
    JSON.stringify({
      ...journal,
      entries: journal.entries.slice(0, 2).map((e, i) => ({ ...e, when: [1795600687602, 1795600689350][i] })),
    }),
  );
  const init = readFileSync(join(migrationsFolder, "0000_init.sql"), "utf8");
  writeFileSync(
    join(dir, "0000_init.sql"),
    init.replace(`"coder_kind" text,`, `"coder_kind" text DEFAULT 'crowd' NOT NULL,`),
  );
  writeFileSync(join(dir, "0001_seed.sql"), readFileSync(join(migrationsFolder, "0001_seed.sql")));
  return dir;
}

describe("migrations", () => {
  it("bring a 0.9.0 server's database up to date as the server runs them (by the journal's times)", async () => {
    const client = await PGlite.create();
    const db = drizzle({ client });
    await runMigrations(db, { migrationsFolder: folder090() });
    await client.exec(`INSERT INTO studies (name, public_id, coder_kind) VALUES ('experts', 'aaaaaaaaaaaa', 'expert')`);
    await runMigrations(db, { migrationsFolder });
    await upgradeDatabase(onPglite(client));
    expect((await client.query("SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations")).rows).toEqual([
      { n: 10 },
    ]);
    expect((await client.query(`SELECT "join" FROM studies`)).rows).toEqual([{ join: { signIn: true } }]);
    // A new study hasn't chosen how coders join
    await client.exec(`INSERT INTO studies (name, public_id) VALUES ('new', 'bbbbbbbbbbbb')`);
    expect((await client.query(`SELECT "join" FROM studies WHERE name = 'new'`)).rows).toEqual([{ join: null }]);
    await client.close();
  }, 60_000);

  it("apply to an empty database, once, with the seed rows", async () => {
    const db = await openPglite();
    const tables = await query<{ name: string }>(
      db,
      "SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(tables.map((t) => t.name)).toContain("annotation_values");
    expect(tables.length).toBe(40);
    expect(await query(db, "SELECT relpersistence FROM pg_class WHERE relname = 'rate_limits'")).toEqual([
      { relpersistence: "u" },
    ]);
    // The default plan of a fresh server
    expect(await query(db, "SELECT name FROM plans")).toEqual([{ name: "Default" }]);
    expect(await query(db, "SELECT registration, default_plan_id AS plan FROM server_settings")).toEqual([
      { registration: { requests: true }, plan: 1 },
    ]);
    const applied = await query<{ n: number }>(db, "SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations");
    await db.close();
    expect(applied[0]!.n).toBeGreaterThan(0);
  }, 30_000); // PGlite starts in seconds, slower while other test files run

  it("the tables that grow with units, coders and answers have BIGINT ids, and so has what refers to them", async () => {
    const db = await openPglite();
    const columns = await query<{ at: string; type: string }>(
      db,
      `SELECT table_name || '.' || column_name AS at, data_type AS type FROM information_schema.columns
       WHERE table_schema = 'public'`,
    );
    const type = Object.fromEntries(columns.map((c) => [c.at, c.type]));
    for (const table of ["units", "unit_values", "unit_versions", "coder_sessions", "session_devices", "links"])
      expect([table, type[`${table}.id`]]).toEqual([table, "bigint"]);
    expect(type["design_versions.id"]).toBe("bigint");
    // Every column that refers to one of them (by its foreign key)
    const references = await query<{ at: string }>(
      db,
      `SELECT k.table_name || '.' || k.column_name AS at
       FROM information_schema.referential_constraints r
       JOIN information_schema.key_column_usage k ON k.constraint_name = r.constraint_name
       JOIN information_schema.key_column_usage p ON p.constraint_name = r.unique_constraint_name
       WHERE p.table_name IN ('units', 'unit_values', 'unit_versions', 'coder_sessions', 'session_devices', 'links', 'design_versions')`,
    );
    expect(references.length).toBeGreaterThan(15);
    for (const { at } of references) expect([at, type[at]]).toEqual([at, "bigint"]);
    expect(type["session_deletions.session_id"]).toBe("bigint");
    expect(type["studies.id"]).toBe("integer");
    await db.close();
  }, 30_000);

  it("what is always written can't be missing; emails are lowercase; the common paths have indexes", async () => {
    const db = await openPglite();
    const nullable = await query<{ at: string }>(
      db,
      `SELECT table_name || '.' || column_name AS at FROM information_schema.columns
       WHERE table_schema = 'public' AND is_nullable = 'YES'`,
    );
    const mayBeNull = new Set(nullable.map((c) => c.at));
    for (const at of [
      "coder_sessions.link_id",
      "coder_sessions.created",
      "links.created",
      "annotation_values.design_version_id",
      "deployment_versions.client_release",
      "deployment_versions.client_commit",
    ])
      expect([at, mayBeNull.has(at)]).toEqual([at, false]);
    // Null where it means something: a coder-level answer has no unit
    expect(mayBeNull.has("annotation_values.unit_id")).toBe(true);

    await expect(query(db, "INSERT INTO users (email) VALUES ('Anna@Example.com')")).rejects.toThrow();
    await query(db, "INSERT INTO users (email) VALUES ('anna@example.com')");

    const indexes = await query<{ name: string }>(db, "SELECT indexname AS name FROM pg_indexes");
    expect(indexes.map((i) => i.name)).toEqual(
      expect.arrayContaining([
        "unit_versions_study_current",
        "annotation_values_unit_version",
        "annotation_values_study",
        "annotation_values_design_version",
        "annotation_values_device",
        "unit_serves_unit_version",
        "unit_serves_unit",
        "unit_leases_session",
        "unit_leases_unit",
        "unit_codings_unit",
        "coder_sessions_link",
      ]),
    );
    await db.close();
  }, 30_000);

  it("an answer about a unit names the version of the unit the coder saw", async () => {
    const db = await openPglite();
    await query(db, "INSERT INTO studies (name, public_id) VALUES ('s', 'abcdefghijkl')");
    await query(db, "INSERT INTO design_versions (study_id, format_version, items) VALUES (1, 2, '[]')");
    await query(db, "INSERT INTO links (study_id, label, secret) VALUES (1, 'l', 'x')");
    await query(
      db,
      "INSERT INTO coders (study_id, coder, joined_by, distribution, pseudonym) VALUES (1, 'c', 'public', 'all', 'p')",
    );
    await query(db, "INSERT INTO coder_sessions (study_id, link_id, coder) VALUES (1, 1, 'c')");
    await query(db, "INSERT INTO units (study_id, external_id) VALUES (1, 'u')");
    await query(db, "INSERT INTO unit_versions (study_id, unit_id, from_deploy) VALUES (1, 1, 1)");
    const insert = (unit: string, version: string) =>
      query(
        db,
        `INSERT INTO annotation_values (study_id, session_id, unit_id, unit_version_id, design_version_id, variable, value, created, updated)
         VALUES (1, 1, ${unit}, ${version}, 1, 'q', '{}', now(), now())`,
      );
    await expect(insert("1", "NULL")).rejects.toThrow();
    await insert("1", "1");
    await insert("NULL", "NULL");
    await db.close();
  }, 30_000);

  it("0.10 gives 0.9.0's coders random ids, pseudonyms, names and participant ids; designs get participantParam", async () => {
    const db = await at090();
    const session = {
      invite: { mode: "crowd", coderParam: { param: "PID" } },
      end: { redirectUrl: "https://p.example/?id=$session.coder" },
    };
    const items = [
      { type: "question", name: "q", variable: { type: "confirm", question: "Hi $session.coder_x $session.coder" } },
    ];
    await db.exec(`
      INSERT INTO studies (name, public_id, coder_kind, redirect_urls) VALUES ('experts', 'aaaaaaaaaaaa', 'expert', '{}'),
        ('crowd', 'bbbbbbbbbbbb', 'crowd', '{"done": "https://p.example/?id=$session.coder"}');
      INSERT INTO design_versions (study_id, items, session) VALUES (1, '[]', '{"invite": {"mode": "coders", "link": "per_coder"}}'),
        (2, '${JSON.stringify(items)}', '${JSON.stringify(session)}');
      INSERT INTO links (study_id, label, secret) VALUES (1, 'l', 'x'), (2, 'l', 'y');
      INSERT INTO coders (study_id, coder, kind, email) VALUES (1, 'Anna', 'expert', 'anna@uni.nl'), (1, 'bob', 'expert', NULL);
      INSERT INTO coders (study_id, coder, kind) VALUES (2, 'P1', 'crowd');
      INSERT INTO coder_sessions (study_id, link_id, coder, session) VALUES (1, 1, 'Anna', '{"coder": "Anna"}'),
        (2, 2, 'P1', '{"coder": "P1"}'), (2, 2, NULL, '{}'), (2, 2, NULL, '{"source": "mail"}');
    `);
    await migrate(db, TO_0_10);
    const coders = (
      await db.query<Record<string, string | null>>(
        "SELECT study_id, coder, kind, name, email, participant_id, pseudonym FROM coders ORDER BY study_id, coder IN ('Anna', 'bob', 'P1') DESC, coder",
      )
    ).rows;
    expect(coders.slice(0, 3).map((c) => ({ ...c, pseudonym: undefined }))).toEqual([
      { study_id: 1, coder: "Anna", kind: "expert", name: "Anna", email: "anna@uni.nl", participant_id: null },
      { study_id: 1, coder: "bob", kind: "expert", name: "bob", email: null, participant_id: null },
      { study_id: 2, coder: "P1", kind: "crowd", name: null, email: null, participant_id: "P1" },
    ]);
    // The sessions without a coder have one each now: a new crowd coder with a random id, without a participant id
    const made = coders.slice(3);
    expect(made).toHaveLength(2);
    for (const c of made) {
      expect(c.coder).toMatch(/^[2-9a-km-np-z]{8}$/);
      expect([c.kind, c.participant_id]).toEqual(["crowd", null]);
    }
    for (const c of coders) expect(c.pseudonym).toMatch(/^[a-z]+ [a-z]+ [a-z]+$/);
    expect(new Set(coders.map((c) => `${c.study_id} ${c.pseudonym}`)).size).toBe(coders.length);
    const sessions = (
      await db.query<{ coder: string; session: Record<string, string> }>(
        "SELECT coder, session FROM coder_sessions WHERE study_id = 2 ORDER BY id",
      )
    ).rows;
    expect(sessions.map((s) => s.session.coder)).toEqual(sessions.map((s) => s.coder));
    expect(sessions[2]!.session.source).toBe("mail");
    // A crowd's design: participantParam, and $session.coder (the id from the link) is $session.participant_id
    const [design] = (
      await db.query<{ items: unknown; session: unknown }>(
        "SELECT items, session FROM design_versions WHERE study_id = 2",
      )
    ).rows;
    expect(design!.session).toEqual({
      invite: { mode: "crowd", participantParam: { param: "PID" } },
      end: { redirectUrl: "https://p.example/?id=$session.participant_id" },
    });
    expect(JSON.stringify(design!.items)).toContain("Hi $session.coder_x $session.participant_id");
    const [study] = (await db.query<{ redirect_urls: unknown }>("SELECT redirect_urls FROM studies WHERE id = 2")).rows;
    expect(study!.redirect_urls).toEqual({ done: "https://p.example/?id=$session.participant_id" });
    // An expert coder has a name and no participant id; a crowd's coder no name and no email address
    await expect(
      db.exec("INSERT INTO coders (study_id, coder, kind, pseudonym) VALUES (1, 'x', 'expert', 'p')"),
    ).rejects.toThrow();
    await expect(
      db.exec("INSERT INTO coders (study_id, coder, kind, pseudonym, name) VALUES (2, 'x', 'crowd', 'p', 'n')"),
    ).rejects.toThrow();
    await db.close();
  }, 30_000);

  it("0.10 renames URL parameters now built in, logs crowds' deleted participant ids, and marks designs format 2", async () => {
    const db = await at090();
    const session = {
      invite: { mode: "crowd" },
      urlParams: [{ name: "email" }, { name: "pseudonym", param: "nick" }, { name: "channel" }],
      end: { redirectUrl: "https://p.example/?m=$session.email&c=$session.coder" },
    };
    const items = [
      { type: "question", name: "q", variable: { type: "confirm", question: "$session.email $session.emails" } },
      { type: "experiment", name: "arm", variable: { type: "experiment", draw: "url_param", param: "email" } },
    ];
    await db.exec(`
      INSERT INTO studies (name, public_id, coder_kind, redirect_urls) VALUES
        ('crowd', 'aaaaaaaaaaaa', 'crowd', '{"done": "https://p.example/?m=$session.email"}'),
        ('experts', 'bbbbbbbbbbbb', 'expert', '{}');
      INSERT INTO design_versions (study_id, items, session) VALUES (1, '${JSON.stringify(items)}', '${JSON.stringify(session)}'),
        (2, '[]', '{"invite": {"mode": "coders", "link": "per_coder"}}');
      INSERT INTO links (study_id, label, secret) VALUES (1, 'l', 'x');
      INSERT INTO coder_sessions (study_id, link_id, coder, session) VALUES
        (1, 1, NULL, '{"email": "a@b.nl", "pseudonym": "Al", "channel": "mail"}');
      INSERT INTO session_deletions (study_id, session_id, coder, answers) VALUES
        (1, 10, 'P-7', 1), (1, 11, 'sha256:abc', 1), (1, 12, NULL, 1), (2, 13, 'anna', 1);
    `);
    await migrate(db, TO_0_10);
    const [design] = (
      await db.query<{ items: unknown; session: unknown; format_version: number }>(
        "SELECT items, session, format_version FROM design_versions WHERE study_id = 1",
      )
    ).rows;
    expect(design!.session).toEqual({
      invite: { mode: "crowd" },
      urlParams: [
        { name: "email_param", param: "email" },
        { name: "pseudonym_param", param: "nick" },
        { name: "channel" },
      ],
      end: { redirectUrl: "https://p.example/?m=$session.email_param&c=$session.participant_id" },
    });
    expect(design!.items).toEqual([
      {
        type: "question",
        name: "q",
        variable: { type: "confirm", question: "$session.email_param $session.emails" },
      },
      { type: "experiment", name: "arm", variable: { type: "experiment", draw: "url_param", param: "email_param" } },
    ]);
    expect(design!.format_version).toBe(2);
    const [study] = (await db.query<{ redirect_urls: unknown }>("SELECT redirect_urls FROM studies WHERE id = 1")).rows;
    expect(study!.redirect_urls).toEqual({ done: "https://p.example/?m=$session.email_param" });
    const [values] = (
      await db.query<{ session: Record<string, string> }>("SELECT session FROM coder_sessions WHERE study_id = 1")
    ).rows;
    expect(values!.session).toMatchObject({ email_param: "a@b.nl", pseudonym_param: "Al", channel: "mail" });
    expect(values!.session).not.toHaveProperty("email");
    // A crowd's deletion log: the coder was its participant id (not one kept as a hash); experts' are names
    const deletions = (
      await db.query<{ coder: string | null; participant_id: string | null }>(
        "SELECT coder, participant_id FROM session_deletions ORDER BY session_id",
      )
    ).rows;
    expect(deletions.map((d) => d.participant_id)).toEqual(["P-7", null, null, null]);
    await db.close();
  }, 30_000);

  it("0.10 marks expert coders' addresses confirmed where they signed in with them and the study requires it", async () => {
    const db = await at090();
    const login = '{"invite": {"mode": "coders", "link": "login"}}';
    const perCoder = '{"invite": {"mode": "coders", "link": "per_coder"}}';
    await db.exec(`
      INSERT INTO studies (name, public_id, coder_kind) VALUES ('login', 'aaaaaaaaaaaa', 'expert'), ('links', 'bbbbbbbbbbbb', 'expert');
      INSERT INTO design_versions (study_id, items, session) VALUES (1, '[]', '${login}'), (2, '[]', '${perCoder}');
      INSERT INTO deployments (study_id, design_version_id, version, updated) VALUES (1, 1, 1, now()), (2, 2, 1, now());
      INSERT INTO links (study_id, label, secret) VALUES (1, 'l', 'x'), (2, 'l', 'y');
      INSERT INTO coders (study_id, coder, kind, email) VALUES
        (1, 'Anna', 'expert', 'anna@uni.nl'), (1, 'Bob', 'expert', 'bob@uni.nl'), (2, 'Cleo', 'expert', 'cleo@uni.nl');
      INSERT INTO coder_sessions (study_id, link_id, coder, email, created) VALUES
        (1, 1, 'Anna', 'Anna@Uni.nl', '2026-10-02'), (1, 1, 'Anna', 'anna@uni.nl', '2026-10-01'),
        (1, 1, 'Bob', 'other@uni.nl', '2026-10-01'), (2, 2, 'Cleo', 'cleo@uni.nl', '2026-10-01');
    `);
    await migrate(db, TO_0_10);
    const confirmed = (
      await db.query<{ coder: string; at: Date | null }>(
        "SELECT coder, email_verified_at AS at FROM coders ORDER BY coder",
      )
    ).rows;
    expect(confirmed.map((c) => [c.coder, c.at && c.at.toISOString().slice(0, 10)])).toEqual([
      ["Anna", "2026-10-01"],
      ["Bob", null],
      ["Cleo", null],
    ]);
    await db.close();
  }, 30_000);

  it("0.10's kinds of coders become how coders join, and each coder's own way of getting units", async () => {
    const db = await at090();
    await migrate(db, TO_0_10);
    const loop = { type: "unit_loop", id: "l", children: [], units: { divide: { codersPerUnit: { max: 2 } } } };
    const experiment = (name: string, variable: object) => ({
      type: "experiment",
      name,
      variable: { type: "experiment", options: [{ value: "a" }, { value: "b" }], ...variable },
    });
    const crowdItems = [
      experiment("arm", { draw: "url_param", param: "arm" }),
      experiment("frame", { draw: "random" }),
      loop,
    ];
    const crowdSession = {
      invite: { mode: "crowd", participantParam: { param: "PID" }, maxCoders: 50 },
      urlParams: [{ name: "arm", values: [{ value: "a" }, { value: "b" }] }],
    };
    const assigned = (session: number, variable: string) =>
      `(2, ${session}, 2, '${variable}', '{"values": [{"value": "a"}]}', true, now(), now())`;
    await db.exec(`
      INSERT INTO studies (name, public_id, coder_kind) VALUES
        ('experts', 'aaaaaaaaaaaa', 'expert'), ('crowd', 'bbbbbbbbbbbb', 'crowd'), ('draft', 'cccccccccccc', 'crowd');
      INSERT INTO design_versions (study_id, format_version, items, session) VALUES
        (1, 2, '[]', '{"invite": {"mode": "coders", "link": "login"}}'),
        (2, 2, '${JSON.stringify(crowdItems)}', '${JSON.stringify(crowdSession)}'),
        (3, 2, '[]', '{"invite": {"mode": "crowd"}}');
      INSERT INTO deployments (study_id, design_version_id, version, updated) VALUES (1, 1, 1, now()), (2, 2, 1, now());
      INSERT INTO links (study_id, label, secret) VALUES (1, 'l', 'x'), (2, 'l', 'y');
      INSERT INTO coders (study_id, coder, kind, pseudonym, name, email, participant_id) VALUES
        (1, 'anna1234', 'expert', 'p1', 'Anna', 'anna@uni.nl', NULL),
        (2, 'panel123', 'crowd', 'p1', NULL, NULL, 'P1'), (2, 'anon1234', 'crowd', 'p2', NULL, NULL, NULL);
      INSERT INTO coder_sessions (study_id, link_id, coder, ended) VALUES
        (1, 1, 'anna1234', '{"outcome": "complete", "at": "2026-10-01T10:00:00.000Z"}'),
        (2, 2, 'panel123', '{"outcome": "screenout", "at": "2026-10-01T10:00:00.000Z"}'), (2, 2, 'anon1234', NULL);
      INSERT INTO annotation_values (study_id, session_id, design_version_id, variable, value, assigned, created, updated)
        VALUES ${assigned(2, "arm")}, ${assigned(2, "frame")}, ${assigned(3, "frame")};
    `);
    for (const tag of ["0003_release_0_11", "0004_joining", "0005_block_message", "0006_link_ways"])
      await migrate(db, tag);
    await upgradeDatabase(onPglite(db));
    const all = async (text: string) => (await db.query(text)).rows;
    // The kind of coders and the design's invitation are the study's way of joining, the draft's and the deployed one
    const link = { signIn: false, participantParam: { param: "PID" }, maxCoders: 50 };
    expect(await all(`SELECT "join", distribution->>'mode' AS distribution FROM studies ORDER BY id`)).toEqual([
      { join: { signIn: true }, distribution: "own" },
      { join: link, distribution: "divided" },
      { join: { signIn: false }, distribution: null },
    ]);
    const divide = { codersPerUnit: { max: 2 } };
    expect(await all(`SELECT "join", distribution, divide FROM deployments ORDER BY study_id`)).toEqual([
      { join: { signIn: true }, distribution: { mode: "own" }, divide: null },
      { join: link, distribution: { mode: "divided", divide }, divide },
    ]);
    // A coder joined as their kind said, and gets units as the study gave them
    expect(
      await all("SELECT coder, joined_by, distribution, blocked_at FROM coders ORDER BY study_id, coder DESC"),
    ).toEqual([
      { coder: "anna1234", joined_by: "invited", distribution: "own", blocked_at: null },
      { coder: "panel123", joined_by: "participant_id", distribution: "divided", blocked_at: null },
      { coder: "anon1234", joined_by: "public", distribution: "divided", blocked_at: null },
    ]);
    // A complete session was first complete when it ended; a condition was the link's or drawn
    const sessions = await all(
      `SELECT coder, first_completed AS first, condition_sources AS sources, deletion_key AS key FROM coder_sessions ORDER BY id`,
    );
    expect(sessions).toEqual([
      { coder: "anna1234", first: new Date("2026-10-01T10:00:00.000Z"), sources: {}, key: null },
      { coder: "panel123", first: null, sources: { arm: "link", frame: "drawn" }, key: null },
      { coder: "anon1234", first: null, sources: { frame: "drawn" }, key: null },
    ]);
    // The designs are in the current format: no invitation, the experiment drawn unless the link says
    const [design] = (
      await db.query<{ items: { children: { variable?: object }[] }[]; session: object; format: number }>(
        "SELECT items, session, format_version AS format FROM design_versions WHERE study_id = 2",
      )
    ).rows;
    expect(design!.format).toBe(DESIGN_FORMAT_VERSION);
    expect(design!.session).toEqual({ urlParams: crowdSession.urlParams });
    expect(design!.items[0]!.children[0]!.variable).toMatchObject({ draw: "balanced", param: "arm" });
    await db.close();
  }, 60_000);

  it("a study whose coders get units in different ways becomes Mixed, with a link per way; links get their study's way", async () => {
    const db = await openPglite();
    const divide = { codersPerUnit: { min: 1 } };
    await query(
      db,
      `INSERT INTO studies (name, public_id, distribution) VALUES ('mixed', 'aaaaaaaaaaaa', '{"mode": "divided", "divide": {"priority": "batch", "batchSize": 5}}'),
        ('one way', 'bbbbbbbbbbbb', '{"mode": "divided", "divide": ${JSON.stringify(divide)}}')`,
    );
    await query(
      db,
      `UPDATE studies SET coder_choices = '{"join": "block", "distribution": "move", "blockMessages": {"join": "j", "distribution": "d"}}' WHERE id = 1`,
    );
    await query(db, `INSERT INTO design_versions (study_id, format_version, items) VALUES (1, 1, '[]'), (2, 1, '[]')`);
    const deployed = JSON.stringify({ mode: "divided", divide });
    await query(
      db,
      `INSERT INTO deployments (study_id, design_version_id, version, updated, distribution, divide) VALUES
        (1, 1, 1, now(), '${deployed}', '${JSON.stringify(divide)}'), (2, 2, 1, now(), '${deployed}', '${JSON.stringify(divide)}')`,
    );
    await query(db, `INSERT INTO links (study_id, label, secret) VALUES (1, 'l', 'x'), (2, 'l', 'y')`);
    await query(
      db,
      `INSERT INTO coders (study_id, coder, joined_by, distribution, pseudonym) VALUES
        (1, 'kept1234', 'public', 'all', 'p1'), (1, 'late1234', 'public', 'divided', 'p2'), (2, 'same1234', 'public', 'divided', 'p1')`,
    );
    const step = DATA_STEPS.find((s) => s.name === "0006_mixed_distribution")!;
    await step.run(db);
    // Once more (an import applies the steps it needs): nothing changes
    await step.run(db);
    expect(await query(db, `SELECT id, distribution FROM studies ORDER BY id`)).toEqual([
      { id: 1, distribution: { mode: "mixed", divide: { priority: "batch", batchSize: 5 } } },
      { id: 2, distribution: { mode: "divided", divide } },
    ]);
    expect(await query(db, `SELECT study_id, distribution FROM deployments ORDER BY study_id`)).toEqual([
      { study_id: 1, distribution: { mode: "mixed", divide } },
      { study_id: 2, distribution: { mode: "divided", divide } },
    ]);
    // The answers about coders who are in for a draft distribution go
    expect(await query(db, `SELECT coder_choices FROM studies WHERE id = 1`)).toEqual([
      { coder_choices: { join: "block", blockMessages: { join: "j" } } },
    ]);
    expect(await query(db, `SELECT study_id, distribution FROM links ORDER BY id`)).toEqual([
      { study_id: 1, distribution: "divided" },
      { study_id: 2, distribution: "divided" },
      { study_id: 1, distribution: "all" },
    ]);
    await db.close();
  }, 30_000);

  it("divided units' numbers lose their order: random without a batch size, batches keep theirs", async () => {
    const db = await openPglite();
    const stored = (divide: object) => JSON.stringify({ mode: "divided", divide });
    const random = { priority: "random", codersPerUnit: { min: 2 } };
    const batch = { priority: "batch", batchSize: 5 };
    await query(
      db,
      `INSERT INTO studies (name, public_id, distribution) VALUES ('random', 'aaaaaaaaaaaa', '${stored(random)}'),
        ('batch', 'bbbbbbbbbbbb', '${JSON.stringify({ mode: "mixed", divide: batch })}'), ('all', 'cccccccccccc', '{"mode": "all"}')`,
    );
    await query(db, `INSERT INTO design_versions (study_id, format_version, items) VALUES (1, 1, '[]'), (2, 1, '[]')`);
    await query(
      db,
      `INSERT INTO deployments (study_id, design_version_id, version, updated, distribution, divide) VALUES
        (1, 1, 1, now(), '${stored(random)}', '${JSON.stringify(random)}'), (2, 2, 1, now(), '{"mode": "all"}', '${JSON.stringify(batch)}')`,
    );
    const step = DATA_STEPS.find((s) => s.name === "0006_divide_without_priority")!;
    await step.run(db);
    await step.run(db);
    expect(await query(db, `SELECT distribution FROM studies ORDER BY id`)).toEqual([
      { distribution: { mode: "divided", divide: { codersPerUnit: { min: 2 } } } },
      { distribution: { mode: "mixed", divide: { batchSize: 5 } } },
      { distribution: { mode: "all" } },
    ]);
    expect(await query(db, `SELECT distribution, divide FROM deployments ORDER BY study_id`)).toEqual([
      {
        distribution: { mode: "divided", divide: { codersPerUnit: { min: 2 } } },
        divide: { codersPerUnit: { min: 2 } },
      },
      { distribution: { mode: "all" }, divide: { batchSize: 5 } },
    ]);
    await db.close();
  }, 30_000);

  it("“until coders agree” becomes a stop item in the unit blocks that ask its question", async () => {
    const db = await openPglite();
    const until = { agree: 2, questions: ["sentiment"] };
    const draft = { mode: "divided", divide: { until, codersPerUnit: { max: 3 } } };
    const loop = (name: string) => ({
      type: "unit_loop",
      id: "loop_1",
      children: [{ type: "question", name, variable: { type: "nominal", question: "?", options: [] } }],
    });
    await query(
      db,
      `INSERT INTO studies (name, public_id, distribution) VALUES ('s', 'aaaaaaaaaaaa', '${JSON.stringify(draft)}')`,
    );
    await query(
      db,
      `INSERT INTO design_versions (study_id, format_version, items) VALUES
        (1, 6, '${JSON.stringify([loop("sentiment")])}'), (1, 6, '${JSON.stringify([loop("other")])}')`,
    );
    await query(
      db,
      `INSERT INTO deployments (study_id, design_version_id, version, updated, distribution, divide) VALUES
        (1, 1, 1, now(), '${JSON.stringify(draft)}', '${JSON.stringify(draft.divide)}')`,
    );
    const step = DATA_STEPS.find((s) => s.name === "0008_until_to_stop_items")!;
    await step.run(db);
    await step.run(db);
    const stop = { type: "stop", reason: "agreed", when: [{ question: "sentiment", agree: 2 }] };
    const items = await query<{ items: { children: unknown[] }[] }>(
      db,
      `SELECT items FROM design_versions ORDER BY id`,
    );
    // the deployed version asks the question; the latest one doesn't
    expect(items.map((v) => v.items[0].children.length)).toEqual([2, 1]);
    expect(items[0].items[0].children[1]).toEqual(stop);
    const divide = { codersPerUnit: { min: 2, max: 3 } };
    expect(await query(db, `SELECT distribution FROM studies`)).toEqual([
      { distribution: { mode: "divided", divide } },
    ]);
    expect(await query(db, `SELECT distribution, divide FROM deployments`)).toEqual([
      { distribution: { mode: "divided", divide }, divide },
    ]);
    await db.close();
  }, 30_000);

  it("“until coders agree” only deployed: the study's empty draft stays empty", async () => {
    const db = await openPglite();
    const divide = { until: { agree: 2, questions: ["q"] } };
    await query(db, `INSERT INTO studies (name, public_id) VALUES ('s', 'aaaaaaaaaaaa')`);
    await query(db, `INSERT INTO design_versions (study_id, format_version, items) VALUES (1, 6, '[]')`);
    await query(
      db,
      `INSERT INTO deployments (study_id, design_version_id, version, updated, distribution, divide) VALUES
        (1, 1, 1, now(), '${JSON.stringify({ mode: "divided", divide })}', '${JSON.stringify(divide)}')`,
    );
    await DATA_STEPS.find((s) => s.name === "0008_until_to_stop_items")!.run(db);
    expect(await query(db, `SELECT distribution IS NULL AS empty FROM studies`)).toEqual([{ empty: true }]);
    expect(await query(db, `SELECT divide FROM deployments`)).toEqual([{ divide: { codersPerUnit: { min: 2 } } }]);
    await db.close();
  }, 30_000);

  it("studies made before keep needing a recent login for sensitive actions; new ones don't", async () => {
    const db = await PGlite.create();
    const { entries } = JSON.parse(readFileSync(join(migrationsFolder, "meta", "_journal.json"), "utf8")) as {
      entries: { tag: string }[];
    };
    const tags = entries.map((e) => e.tag);
    for (const tag of tags.slice(0, tags.indexOf("0009_study_security"))) await migrate(db, tag);
    await db.exec(`INSERT INTO studies (name, public_id) VALUES ('before', 'aaaaaaaaaaaa')`);
    await migrate(db, "0009_study_security");
    await db.exec(`INSERT INTO studies (name, public_id) VALUES ('after', 'bbbbbbbbbbbb')`);
    expect((await db.query(`SELECT name, step_up, second_factor FROM studies ORDER BY id`)).rows).toEqual([
      { name: "before", step_up: true, second_factor: false },
      { name: "after", step_up: false, second_factor: false },
    ]);
    await db.close();
  }, 30_000);

  it("one role per target: a user, a domain or everyone, on the server or on a study", async () => {
    const db = await openPglite();
    await query(db, "INSERT INTO studies (name, public_id) VALUES ('s', 'abcdefghijkl')");
    await query(db, "INSERT INTO users (email) VALUES ('anna@uni.nl')");
    const targets = [
      "(NULL, 1, NULL, 'researcher')",
      "(NULL, NULL, 'uni.nl', 'researcher')",
      "(NULL, NULL, NULL, 'researcher')",
      "(1, 1, NULL, 'READ')",
      "(1, NULL, 'uni.nl', 'READ')",
      "(1, NULL, NULL, 'READ')",
    ];
    const insert = (target: string) =>
      query(db, `INSERT INTO roles (study_id, user_id, email_domain, role) VALUES ${target}`);
    for (const target of targets) await insert(target);
    for (const target of targets) await expect(insert(target.replace("READ", "WRITE")), target).rejects.toThrow();
    // An upsert on the constraint changes the role
    await query(
      db,
      `INSERT INTO roles (study_id, user_id, email_domain, role) VALUES (1, NULL, NULL, 'WRITE')
       ON CONFLICT ON CONSTRAINT roles_one_per_target DO UPDATE SET role = excluded.role`,
    );
    expect(
      await query(db, "SELECT role FROM roles WHERE study_id = 1 AND user_id IS NULL AND email_domain IS NULL"),
    ).toEqual([{ role: "WRITE" }]);
    await expect(insert("(1, NULL, 'Uni.nl', 'READ')")).rejects.toThrow();
    await db.close();
  }, 30_000);

  it("0.10 lowercases roles' domains and keeps the oldest of a target's roles", async () => {
    const db = await at090();
    await db.exec(`
      INSERT INTO studies (name, public_id) VALUES ('s', 'abcdefghijkl');
      INSERT INTO users (email) VALUES ('anna@uni.nl');
      INSERT INTO roles (study_id, user_id, email_domain, role, granted_at) VALUES
        (1, NULL, 'uni.nl', 'WRITE', '2026-10-02'), (1, NULL, 'Uni.NL', 'READ', '2026-10-01'),
        (1, NULL, NULL, 'WRITE', '2026-10-02'), (1, NULL, NULL, 'READ', '2026-10-01'), (1, NULL, NULL, 'READ', '2026-10-03'),
        (1, 1, NULL, 'ADMIN', '2026-10-05'), (NULL, NULL, 'uni.nl', 'researcher', '2026-10-05');
    `);
    await migrate(db, TO_0_10);
    const rows = (
      await db.query<{ target: string; role: string }>(
        "SELECT concat_ws(' ', study_id, user_id, email_domain) AS target, role FROM roles ORDER BY id",
      )
    ).rows;
    expect(rows).toEqual([
      { target: "1 uni.nl", role: "READ" },
      { target: "1", role: "READ" },
      { target: "1 1", role: "ADMIN" },
      { target: "uni.nl", role: "researcher" },
    ]);
    await db.close();
  }, 30_000);

  it("0.10 gives 0.9.0's keys the API audience and their scopes, and studies their key scopes and AI policy", async () => {
    const db = await at090();
    await db.exec(`
      INSERT INTO users (email) VALUES ('jane@uni.nl');
      INSERT INTO api_keys (user_id, label, key_hash, prefix) VALUES (1, 'R', 'h1', 'p');
      INSERT INTO studies (name, public_id) VALUES ('s', 'aaaaaaaaaaaa');
    `);
    await migrate(db, TO_0_10);
    // A key could do all there was: so it still can, with unit texts (results:read covered them) and making studies
    // (studies:write covered it); no key came through OAuth
    expect((await db.query("SELECT label, audience, scopes, study_ids FROM api_keys")).rows).toEqual([
      {
        label: "R",
        audience: "api",
        scopes: ["studies:read", "studies:write", "studies:deploy", "results:read", "units:read", "studies:create"],
        study_ids: null,
      },
    ]);
    // A study let keys do all; its AI policy is designing and managing, without consents (there were none)
    expect((await db.query("SELECT key_scopes, ai_level, ai_data FROM studies")).rows).toEqual([
      {
        key_scopes: ["studies:read", "studies:write", "studies:deploy", "results:read", "coders:details", "units:read"],
        ai_level: "design",
        ai_data: [],
      },
    ]);
    expect((await db.query("SELECT * FROM study_ai_consents")).rows).toEqual([]);
    await db.close();
  }, 30_000);
});
