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
import { teamsFrom0101 } from "./coderAccountsMigration.js";

/** Runs a migration's statements (`migrations/<tag>.sql`). */
async function migrate(db: PGlite, tag: string): Promise<void> {
  const text = readFileSync(join(migrationsFolder, `${tag}.sql`), "utf8");
  for (const statement of text.split("--> statement-breakpoint")) if (statement.trim()) await db.exec(statement);
}

/** The migrations' tags in the journal's order: all of them from `first` on, or those before `before`. */
function journalTags(): string[] {
  const { entries } = JSON.parse(readFileSync(join(migrationsFolder, "meta", "_journal.json"), "utf8")) as {
    entries: { tag: string }[];
  };
  return entries.map((e) => e.tag);
}
const tagsFrom = (first: string) => journalTags().slice(journalTags().indexOf(first));
const tagsBefore = (before: string) => journalTags().slice(0, journalTags().indexOf(before));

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
      { n: 20 },
    ]);
    // 0.9.0's experts are a team; a new study says what it is
    expect((await client.query(`SELECT kind FROM studies`)).rows).toEqual([{ kind: "team" }]);
    await expect(client.exec(`INSERT INTO studies (name, public_id) VALUES ('new', 'bbbbbbbbbbbb')`)).rejects.toThrow();
    await client.close();
  }, 60_000);

  it("apply to an empty database, once, with the seed rows", async () => {
    const db = await openPglite();
    const tables = await query<{ name: string }>(
      db,
      "SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(tables.map((t) => t.name)).toContain("annotation_values");
    expect(tables.length).toBe(43);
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
    await query(db, "INSERT INTO studies (name, public_id, kind) VALUES ('s', 'abcdefghijkl', 'crowd')");
    await query(db, "INSERT INTO design_versions (study_id, format_version, items) VALUES (1, 2, '[]')");
    await query(db, "INSERT INTO links (study_id, label, secret) VALUES (1, 'l', 'x')");
    await query(db, "INSERT INTO coders (study_id, coder, joined_by, pseudo_id) VALUES (1, 'c', 'public', 'p')");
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
        (1, 1, 'Anna', 'Anna@Uni.nl', '2026-10-02T00:00:00Z'), (1, 1, 'Anna', 'anna@uni.nl', '2026-10-01T00:00:00Z'),
        (1, 1, 'Bob', 'other@uni.nl', '2026-10-01T00:00:00Z'), (2, 2, 'Cleo', 'cleo@uni.nl', '2026-10-01T00:00:00Z');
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

  it("0.10's kinds of coders become a team or a crowd, with one way of getting units", async () => {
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
    for (const tag of tagsFrom("0003_release_0_11")) await migrate(db, tag);
    await upgradeDatabase(onPglite(db));
    const all = async (text: string) => (await db.query(text)).rows;
    // The kind of coders and the design's invitation say who the coders are; the draft's way and the deployed one
    expect(
      await all(
        `SELECT kind, participant_param, max_coders, distribution->>'mode' AS distribution FROM studies ORDER BY id`,
      ),
    ).toEqual([
      { kind: "team", participant_param: null, max_coders: null, distribution: "own" },
      { kind: "crowd", participant_param: { param: "PID" }, max_coders: 50, distribution: "divided" },
      // A study from before the Coders page's setup counts as set up, with its kind's default
      { kind: "crowd", participant_param: null, max_coders: null, distribution: "all" },
    ]);
    const divide = { codersPerUnit: { max: 2 } };
    expect(await all(`SELECT distribution FROM deployments ORDER BY study_id`)).toEqual([
      { distribution: { mode: "own" } },
      { distribution: { mode: "divided", divide } },
    ]);
    // The deployed design's participant id and most coders, also as deployed
    expect(await all(`SELECT participant_param, max_coders, self_sign_up FROM deployments ORDER BY study_id`)).toEqual([
      { participant_param: null, max_coders: null, self_sign_up: null },
      { participant_param: { param: "PID" }, max_coders: 50, self_sign_up: null },
    ]);
    // A coder joined as their kind said
    expect(await all("SELECT coder, joined_by, blocked_at FROM coders ORDER BY study_id, coder DESC")).toEqual([
      { coder: "anna1234", joined_by: "invited", blocked_at: null },
      { coder: "panel123", joined_by: "participant_id", blocked_at: null },
      { coder: "anon1234", joined_by: "public", blocked_at: null },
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
    // The URL parameter is a design variable, so it gets a name of its own (its key stays)
    const [arm] = crowdSession.urlParams;
    expect(design!.session).toEqual({ urlParams: [{ ...arm, name: "arm_param", param: "arm" }] });
    expect(design!.items[0]!.children[0]!.variable).toMatchObject({ draw: "balanced", param: "arm_param" });
    await db.close();
  }, 60_000);

  it("0.10: expert coders or a team design make a team; an optional participant id makes a single link", async () => {
    const db = await at090();
    await migrate(db, TO_0_10);
    const crowd = (participantParam?: object) => JSON.stringify({ invite: { mode: "crowd", participantParam } });
    await db.exec(`
      INSERT INTO studies (name, public_id, coder_kind) VALUES
        ('experts, then a crowd draft', 'aaaaaaaaaaaa', NULL), ('team draft', 'bbbbbbbbbbbb', NULL),
        ('optional id', 'cccccccccccc', 'crowd'), ('required id', 'dddddddddddd', 'crowd');
      INSERT INTO design_versions (study_id, format_version, items, session) VALUES
        (1, 2, '[]', '${crowd()}'), (2, 2, '[]', '{"invite": {"mode": "coders"}}'),
        (3, 2, '[]', '${crowd({ param: "PID", optional: true })}'), (4, 2, '[]', '${crowd({ param: "PID" })}');
      INSERT INTO deployments (study_id, design_version_id, version, updated) VALUES (3, 3, 1, now()), (4, 4, 1, now());
      INSERT INTO coders (study_id, coder, kind, pseudonym, name, email, participant_id) VALUES
        (1, 'gina1234', 'expert', 'p1', 'Gina', 'gina@uni.nl', NULL),
        (3, 'panel123', 'crowd', 'p1', NULL, NULL, 'P1'), (3, 'anon1234', 'crowd', 'p2', NULL, NULL, NULL);
    `);
    for (const tag of tagsFrom("0003_release_0_11")) await migrate(db, tag);
    await upgradeDatabase(onPglite(db));
    const all = async (text: string) => (await db.query(text)).rows;
    expect(await all(`SELECT kind, participant_param FROM studies ORDER BY id`)).toEqual([
      { kind: "team", participant_param: null },
      { kind: "team", participant_param: null },
      { kind: "crowd", participant_param: null },
      { kind: "crowd", participant_param: { param: "PID" } },
    ]);
    expect(await all(`SELECT coder, joined_by, blocked_at FROM coders ORDER BY study_id, coder DESC`)).toEqual([
      { coder: "gina1234", joined_by: "invited", blocked_at: null },
      { coder: "panel123", joined_by: "participant_id", blocked_at: null },
      { coder: "anon1234", joined_by: "public", blocked_at: null },
    ]);
    await db.close();
  }, 60_000);

  it("a study becomes a team or a crowd, with one way of getting units and one link", async () => {
    const db = await PGlite.create();
    for (const tag of tagsBefore("0010_team_or_crowd")) await migrate(db, tag);
    const divide = { codersPerUnit: { min: 2 } };
    const link = { signIn: false, participantParam: { param: "PID" }, maxCoders: 20 };
    await db.exec(`
      INSERT INTO studies (name, public_id, "join", distribution) VALUES
        ('mixed', 'aaaaaaaaaaaa', '{"signIn": true}', '{"mode": "mixed", "divide": ${JSON.stringify(divide)}}'),
        ('crowd', 'bbbbbbbbbbbb', '${JSON.stringify(link)}', '{"mode": "own"}'),
        ('signed in as deployed', 'cccccccccccc', NULL, '{"mode": "all"}');
      INSERT INTO design_versions (study_id, format_version, items) VALUES (1, 8, '[]'), (2, 8, '[]'), (3, 8, '[]');
      INSERT INTO deployments (study_id, design_version_id, version, updated, "join", distribution) VALUES
        (1, 1, 1, now(), '{"signIn": true, "signup": {"open": true, "maxCoders": 9}}', '{"mode": "mixed"}'),
        (2, 2, 1, now(), '${JSON.stringify(link)}', '{"mode": "own"}'),
        (3, 3, 1, now(), '{"signIn": true}', '{"mode": "all"}');
      INSERT INTO links (study_id, label, secret, distribution) VALUES
        (1, 'l', 'x', 'all'), (1, 'l', 'y', 'divided'), (2, 'l', 'z', 'all');
      INSERT INTO coders (study_id, coder, joined_by, distribution, pseudonym, name, email) VALUES
        (1, 'anna1234', 'invited', 'own', 'p1', 'Anna', 'anna@uni.nl'),
        (1, 'bob12345', 'signup', 'all', 'p2', NULL, 'bob@uni.nl'),
        (1, 'anon1234', 'public', 'all', 'p3', NULL, NULL);
    `);
    await migrate(db, "0010_team_or_crowd");
    const all = async (text: string) => (await db.query(text)).rows;
    // Signed in, in the draft or as deployed: a team; the most coders and a crowd's participant id as deployed
    expect(await all(`SELECT kind, participant_param, max_coders, distribution FROM studies ORDER BY id`)).toEqual([
      { kind: "team", participant_param: null, max_coders: 9, distribution: { mode: "divided", divide } },
      { kind: "crowd", participant_param: { param: "PID" }, max_coders: 20, distribution: { mode: "all" } },
      { kind: "team", participant_param: null, max_coders: null, distribution: { mode: "own" } },
    ]);
    expect(await all(`SELECT distribution FROM deployments ORDER BY study_id`)).toEqual([
      { distribution: { mode: "own" } },
      { distribution: { mode: "all" } },
      { distribution: { mode: "own" } },
    ]);
    // Who signed up is a coder like the others; who came by the link keeps their answers, but is blocked
    const coders = await all(
      `SELECT coder, joined_by, blocked_at IS NOT NULL AS blocked FROM coders ORDER BY pseudonym`,
    );
    expect(coders).toEqual([
      { coder: "anna1234", joined_by: "invited", blocked: false },
      { coder: "bob12345", joined_by: "invited", blocked: false },
      { coder: "anon1234", joined_by: "public", blocked: true },
    ]);
    // One link per study: the first
    expect(await all(`SELECT secret, retired_at IS NOT NULL AS retired FROM links ORDER BY id`)).toEqual([
      { secret: "x", retired: false },
      { secret: "y", retired: true },
      { secret: "z", retired: false },
    ]);
    await db.close();
  }, 30_000);

  it("a crowd's optional participant id makes a single link; a required one stays", async () => {
    const db = await PGlite.create();
    for (const tag of tagsBefore("0012_crowd_groups")) await migrate(db, tag);
    await db.exec(`
      INSERT INTO studies (name, public_id, kind, participant_param) VALUES
        ('optional', 'aaaaaaaaaaaa', 'crowd', '{"param": "PID", "optional": true}'),
        ('required', 'bbbbbbbbbbbb', 'crowd', '{"param": "PID", "optional": false}');
    `);
    await migrate(db, "0012_crowd_groups");
    expect((await db.query(`SELECT participant_param FROM studies ORDER BY id`)).rows).toEqual([
      { participant_param: null },
      { participant_param: { param: "PID" } },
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
      `INSERT INTO studies (name, public_id, kind, distribution) VALUES ('random', 'aaaaaaaaaaaa', 'crowd', '${stored(random)}'),
        ('batch', 'bbbbbbbbbbbb', 'crowd', '${stored(batch)}'), ('all', 'cccccccccccc', 'crowd', '{"mode": "all"}')`,
    );
    await query(db, `INSERT INTO design_versions (study_id, format_version, items) VALUES (1, 1, '[]'), (2, 1, '[]')`);
    await query(
      db,
      `INSERT INTO deployments (study_id, design_version_id, version, updated, distribution) VALUES
        (1, 1, 1, now(), '${stored(random)}'), (2, 2, 1, now(), '{"mode": "all"}')`,
    );
    const step = DATA_STEPS.find((s) => s.name === "0006_divide_without_priority")!;
    await step.run(db);
    await step.run(db);
    expect(await query(db, `SELECT distribution FROM studies ORDER BY id`)).toEqual([
      { distribution: { mode: "divided", divide: { codersPerUnit: { min: 2 } } } },
      { distribution: { mode: "divided", divide: { batchSize: 5 } } },
      { distribution: { mode: "all" } },
    ]);
    expect(await query(db, `SELECT distribution FROM deployments ORDER BY study_id`)).toEqual([
      { distribution: { mode: "divided", divide: { codersPerUnit: { min: 2 } } } },
      { distribution: { mode: "all" } },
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
      `INSERT INTO studies (name, public_id, kind, distribution) VALUES ('s', 'aaaaaaaaaaaa', 'crowd', '${JSON.stringify(draft)}')`,
    );
    await query(
      db,
      `INSERT INTO design_versions (study_id, format_version, items) VALUES
        (1, 6, '${JSON.stringify([loop("sentiment")])}'), (1, 6, '${JSON.stringify([loop("other")])}')`,
    );
    await query(
      db,
      `INSERT INTO deployments (study_id, design_version_id, version, updated, distribution) VALUES
        (1, 1, 1, now(), '${JSON.stringify(draft)}')`,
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
    expect(await query(db, `SELECT distribution FROM deployments`)).toEqual([
      { distribution: { mode: "divided", divide } },
    ]);
    await db.close();
  }, 30_000);

  it("a URL parameter named pseudo_id takes its sessions' values and return links along; $session.pseudonym is $session.pseudo_id", async () => {
    const db = await openPglite();
    const redirects = { complete: "https://panel.example/?p=$session.pseudo_id&n=$session.pseudonym" };
    await query(
      db,
      `INSERT INTO studies (name, public_id, kind, redirect_urls) VALUES
        ('s', 'aaaaaaaaaaaa', 'crowd', '${JSON.stringify(redirects)}'), ('t', 'bbbbbbbbbbbb', 'crowd', '${JSON.stringify(redirects)}')`,
    );
    const session = { urlParams: [{ name: "wave" }, { name: "pseudo_id", param: "pid" }] };
    await query(
      db,
      `INSERT INTO design_versions (study_id, format_version, items, session) VALUES
        (1, 8, '[]', '${JSON.stringify(session)}'), (2, 8, '[]', '{}')`,
    );
    await query(db, "INSERT INTO links (study_id, label, secret) VALUES (1, 'l', 'x'), (2, 'l', 'y')");
    await query(
      db,
      "INSERT INTO coders (study_id, coder, joined_by, pseudo_id) VALUES (1, 'a', 'public', 'p'), (2, 'b', 'public', 'p')",
    );
    await query(
      db,
      `INSERT INTO coder_sessions (study_id, link_id, coder, session) VALUES
        (1, 1, 'a', '{"wave": "1", "pseudo_id": "x"}'), (2, 2, 'b', '{"pseudo_id": "y"}')`,
    );
    await DATA_STEPS.find((s) => s.name === "0013_pseudo_id")!.run(db);
    expect(await query(db, `SELECT session FROM coder_sessions ORDER BY id`)).toEqual([
      { session: { wave: "1", pseudo_id_param: "x" } },
      { session: { pseudo_id: "y" } },
    ]);
    expect(await query(db, `SELECT redirect_urls FROM studies ORDER BY id`)).toEqual([
      { redirect_urls: { complete: "https://panel.example/?p=$session.pseudo_id_param&n=$session.pseudo_id" } },
      { redirect_urls: { complete: "https://panel.example/?p=$session.pseudo_id&n=$session.pseudo_id" } },
    ]);
    await db.close();
  }, 30_000);

  it("URL parameters become design variables: a name an item has moves its sessions' values; return links read $var", async () => {
    const db = await openPglite();
    const redirects = { complete: "https://panel.example/?w=$session.wave&t=$session.topic&s=$session.source" };
    await query(
      db,
      `INSERT INTO studies (name, public_id, kind, redirect_urls) VALUES ('s', 'aaaaaaaaaaaa', 'crowd', '${JSON.stringify(redirects)}')`,
    );
    const session = {
      urlParams: [{ name: "wave" }, { name: "topic" }, { name: "age", coderDetail: { personalData: true } }],
    };
    const items = [{ type: "question", name: "Topic", variable: { type: "text", question: "Topic?" } }];
    await query(
      db,
      `INSERT INTO design_versions (study_id, format_version, items, session) VALUES
        (1, 12, '${JSON.stringify(items)}', '${JSON.stringify(session)}')`,
    );
    await query(db, "INSERT INTO links (study_id, label, secret) VALUES (1, 'l', 'x')");
    await query(db, "INSERT INTO coders (study_id, coder, joined_by, pseudo_id) VALUES (1, 'a', 'public', 'p')");
    await query(
      db,
      `INSERT INTO coder_sessions (study_id, link_id, coder, session) VALUES (1, 1, 'a', '{"wave": "1", "topic": "x"}')`,
    );
    await DATA_STEPS.find((s) => s.name === "0017_url_param_variables")!.run(db);
    expect(await query(db, `SELECT session FROM coder_sessions`)).toEqual([
      { session: { wave: "1", topic_param: "x" } },
    ]);
    expect(await query(db, `SELECT redirect_urls FROM studies`)).toEqual([
      {
        redirect_urls: {
          complete: "https://panel.example/?w=$var.wave.value&t=$var.topic_param.value&s=$session.source",
        },
      },
    ]);
    await db.close();
  }, 30_000);

  it("“until coders agree” only deployed: the study's empty draft stays empty", async () => {
    const db = await openPglite();
    const divide = { until: { agree: 2, questions: ["q"] } };
    await query(db, `INSERT INTO studies (name, public_id, kind) VALUES ('s', 'aaaaaaaaaaaa', 'crowd')`);
    await query(db, `INSERT INTO design_versions (study_id, format_version, items) VALUES (1, 6, '[]')`);
    await query(
      db,
      `INSERT INTO deployments (study_id, design_version_id, version, updated, distribution) VALUES
        (1, 1, 1, now(), '${JSON.stringify({ mode: "divided", divide })}')`,
    );
    await DATA_STEPS.find((s) => s.name === "0008_until_to_stop_items")!.run(db);
    expect(await query(db, `SELECT distribution IS NULL AS empty FROM studies`)).toEqual([{ empty: true }]);
    expect(await query(db, `SELECT distribution FROM deployments`)).toEqual([
      { distribution: { mode: "divided", divide: { codersPerUnit: { min: 2 } } } },
    ]);
    await db.close();
  }, 30_000);

  it("studies made before keep needing a recent login for sensitive actions; new ones don't", async () => {
    const db = await PGlite.create();
    for (const tag of tagsBefore("0009_study_security")) await migrate(db, tag);
    await db.exec(`INSERT INTO studies (name, public_id) VALUES ('before', 'aaaaaaaaaaaa')`);
    await migrate(db, "0009_study_security");
    await db.exec(`INSERT INTO studies (name, public_id) VALUES ('after', 'bbbbbbbbbbbb')`);
    expect((await db.query(`SELECT name, step_up, second_factor FROM studies ORDER BY id`)).rows).toEqual([
      { name: "before", step_up: true, second_factor: false },
      { name: "after", step_up: false, second_factor: false },
    ]);
    await db.close();
  }, 30_000);

  it("a removed unit gets its latest version as its draft copy; deploys restored no units", async () => {
    const db = await PGlite.create();
    for (const tag of tagsBefore("0018_removed_units")) await migrate(db, tag);
    await db.exec(`
      INSERT INTO studies (name, public_id, kind) VALUES ('s', 'aaaaaaaaaaaa', 'crowd');
      INSERT INTO design_versions (study_id, format_version, items) VALUES (1, 13, '[]');
      INSERT INTO unit_field_names (study_id, name) VALUES (1, 'text');
      INSERT INTO unit_values (study_id, hash, value) VALUES (1, 'a', '"old"'), (1, 'b', '"new"');
      INSERT INTO units (study_id, external_id, in_draft, coded) VALUES (1, 'gone', false, true), (1, 'here', true, true);
      INSERT INTO unit_versions (study_id, unit_id, from_deploy, to_deploy) VALUES (1, 1, 1, 1), (1, 1, 2, 2), (1, 2, 1, NULL);
      INSERT INTO unit_version_fields (version_id, field_id, value_id) VALUES (1, 1, 1), (2, 1, 2), (3, 1, 1);
      INSERT INTO deployment_versions (study_id, version, design_version_id, changes, client_release, client_commit)
        VALUES (1, 1, 1, '{"design": true, "units": {"added": 2, "changed": 0, "removed": 0, "sets": false}, "distribution": true}', 'x', 'y'),
          (1, 2, 1, '{"design": false, "units": null, "distribution": true}', 'x', 'y');`);
    await migrate(db, "0018_removed_units");
    expect((await db.query(`SELECT unit_id, value_id FROM unit_draft`)).rows).toEqual([{ unit_id: 1, value_id: 2 }]);
    expect((await db.query(`SELECT changes->'units' AS units FROM deployment_versions ORDER BY version`)).rows).toEqual(
      [{ units: { added: 2, restored: 0, changed: 0, removed: 0, sets: false } }, { units: null }],
    );
    await db.close();
  }, 30_000);

  it("a deployment gets its study's Coders setup as deployed, so running studies don't change", async () => {
    const db = await PGlite.create();
    for (const tag of tagsBefore("0019_deployed_coders_setup")) await migrate(db, tag);
    await db.exec(`
      INSERT INTO studies (name, public_id, kind, participant_param, max_coders, self_sign_up) VALUES
        ('crowd', 'aaaaaaaaaaaa', 'crowd', '{"param": "PID"}', 50, NULL),
        ('team', 'bbbbbbbbbbbb', 'team', NULL, 9, '{"emailDomain": "uni.nl"}'),
        ('draft', 'cccccccccccc', 'team', NULL, 3, '{"emailDomain": null}');
      INSERT INTO design_versions (study_id, format_version, items) VALUES (1, 13, '[]'), (2, 13, '[]'), (3, 13, '[]');
      INSERT INTO deployments (study_id, design_version_id, version, updated, distribution) VALUES
        (1, 1, 1, now(), '{"mode": "all"}'), (2, 2, 1, now(), '{"mode": "own"}');`);
    await migrate(db, "0019_deployed_coders_setup");
    expect(
      (
        await db.query(
          `SELECT study_id, participant_param, max_coders, self_sign_up FROM deployments ORDER BY study_id`,
        )
      ).rows,
    ).toEqual([
      { study_id: 1, participant_param: { param: "PID" }, max_coders: 50, self_sign_up: null },
      { study_id: 2, participant_param: null, max_coders: 9, self_sign_up: { emailDomain: "uni.nl" } },
    ]);
    await db.close();
  }, 30_000);

  it("0.11 links a team's coders to the login of their address, joins those with a session, and connects them", async () => {
    const db = await PGlite.create();
    await teamsFrom0101(async (text) => (await db.exec(text)).at(-1)?.rows ?? []);
    await db.close();
  }, 60_000);

  it("one role per target: a user, a domain or everyone, on the server or on a study", async () => {
    const db = await openPglite();
    await query(db, "INSERT INTO studies (name, public_id, kind) VALUES ('s', 'abcdefghijkl', 'crowd')");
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
