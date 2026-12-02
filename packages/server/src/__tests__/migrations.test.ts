import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { migrationsFolder, openPglite } from "../db/index.js";
import { query } from "./testDb.js";

/** Runs a migration's statements (`migrations/<tag>.sql`). */
async function migrate(db: PGlite, tag: string): Promise<void> {
  const text = readFileSync(join(migrationsFolder, `${tag}.sql`), "utf8");
  for (const statement of text.split("--> statement-breakpoint")) if (statement.trim()) await db.exec(statement);
}

describe("migrations", () => {
  it("apply to an empty database, once, with the seed rows", async () => {
    const db = await openPglite();
    const tables = await query<{ name: string }>(
      db,
      "SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(tables.map((t) => t.name)).toContain("annotation_values");
    expect(tables.length).toBe(39);
    expect(await query(db, "SELECT relpersistence FROM pg_class WHERE relname = 'rate_limits'")).toEqual([
      { relpersistence: "u" },
    ]);
    // The default plan of a fresh server: a crowd's coders can't sign in
    expect(await query(db, "SELECT name, limits->'crowdSignIn' AS \"crowdSignIn\" FROM plans")).toEqual([
      { name: "Default", crowdSignIn: false },
    ]);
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
    await query(db, "INSERT INTO design_versions (study_id, items) VALUES (1, '[]')");
    await query(db, "INSERT INTO links (study_id, label, secret) VALUES (1, 'l', 'x')");
    await query(db, "INSERT INTO coders (study_id, coder, kind, pseudonym) VALUES (1, 'c', 'crowd', 'p')");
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

  it("0003 gives coders random ids, pseudonyms, names and participant ids; designs get participantParam", async () => {
    const db = await PGlite.create();
    for (const tag of ["0000_init", "0001_seed", "0002_session_login_details"]) await migrate(db, tag);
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
    await migrate(db, "0003_coder_ids");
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

  it("0003 renames URL parameters now built in, logs crowds' deleted participant ids, and marks designs format 2", async () => {
    const db = await PGlite.create();
    for (const tag of ["0000_init", "0001_seed", "0002_session_login_details"]) await migrate(db, tag);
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
    await migrate(db, "0003_coder_ids");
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

  it("0006 marks expert coders' addresses confirmed where they signed in with them and the study requires it", async () => {
    const db = await PGlite.create();
    for (const tag of ["0000_init", "0001_seed", "0002_session_login_details", "0003_coder_ids"])
      await migrate(db, tag);
    for (const tag of ["0004_mcp_keys", "0005_deployed_by"]) await migrate(db, tag);
    const login = '{"invite": {"mode": "coders", "link": "login"}}';
    const perCoder = '{"invite": {"mode": "coders", "link": "per_coder"}}';
    await db.exec(`
      INSERT INTO studies (name, public_id, coder_kind) VALUES ('login', 'aaaaaaaaaaaa', 'expert'), ('links', 'bbbbbbbbbbbb', 'expert');
      INSERT INTO design_versions (study_id, items, session) VALUES (1, '[]', '${login}'), (2, '[]', '${perCoder}');
      INSERT INTO deployments (study_id, design_version_id, version, updated) VALUES (1, 1, 1, now()), (2, 2, 1, now());
      INSERT INTO links (study_id, label, secret) VALUES (1, 'l', 'x'), (2, 'l', 'y');
      INSERT INTO coders (study_id, coder, kind, name, email, pseudonym) VALUES
        (1, 'anna0001', 'expert', 'Anna', 'anna@uni.nl', 'p1'), (1, 'bob00001', 'expert', 'Bob', 'bob@uni.nl', 'p2'),
        (2, 'cleo0001', 'expert', 'Cleo', 'cleo@uni.nl', 'p3');
      INSERT INTO coder_sessions (study_id, link_id, coder, email, created) VALUES
        (1, 1, 'anna0001', 'Anna@Uni.nl', '2026-10-02'), (1, 1, 'anna0001', 'anna@uni.nl', '2026-10-01'),
        (1, 1, 'bob00001', 'other@uni.nl', '2026-10-01'), (2, 2, 'cleo0001', 'cleo@uni.nl', '2026-10-01');
    `);
    await migrate(db, "0006_coder_email_verified");
    const confirmed = (
      await db.query<{ coder: string; at: Date | null }>(
        "SELECT coder, email_verified_at AS at FROM coders ORDER BY coder",
      )
    ).rows;
    expect(confirmed.map((c) => [c.coder, c.at && c.at.toISOString().slice(0, 10)])).toEqual([
      ["anna0001", "2026-10-01"],
      ["bob00001", null],
      ["cleo0001", null],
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

  it("0009 lowercases roles' domains and keeps the oldest of a target's roles", async () => {
    const db = await PGlite.create();
    for (const tag of ["0000_init", "0001_seed", "0002_session_login_details", "0003_coder_ids"])
      await migrate(db, tag);
    for (const tag of [
      "0004_mcp_keys",
      "0005_deployed_by",
      "0006_coder_email_verified",
      "0007_key_limits",
      "0008_logging",
    ])
      await migrate(db, tag);
    await db.exec(`
      INSERT INTO studies (name, public_id) VALUES ('s', 'abcdefghijkl');
      INSERT INTO users (email) VALUES ('anna@uni.nl');
      INSERT INTO roles (study_id, user_id, email_domain, role, granted_at) VALUES
        (1, NULL, 'uni.nl', 'WRITE', '2026-10-02'), (1, NULL, 'Uni.NL', 'READ', '2026-10-01'),
        (1, NULL, NULL, 'WRITE', '2026-10-02'), (1, NULL, NULL, 'READ', '2026-10-01'), (1, NULL, NULL, 'READ', '2026-10-03'),
        (1, 1, NULL, 'ADMIN', '2026-10-05'), (NULL, NULL, 'uni.nl', 'researcher', '2026-10-05');
    `);
    await migrate(db, "0009_roles_one_rule");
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

  it("0010 gives OAuth keys the MCP audience, units:read with results:read, and studies their AI policy", async () => {
    const db = await PGlite.create();
    const tags = ["0000_init", "0001_seed", "0002_session_login_details", "0003_coder_ids", "0004_mcp_keys"];
    for (const tag of [
      ...tags,
      "0005_deployed_by",
      "0006_coder_email_verified",
      "0007_key_limits",
      "0008_logging",
      "0009_roles_one_rule",
    ])
      await migrate(db, tag);
    await db.exec(`
      INSERT INTO users (email) VALUES ('jane@uni.nl');
      INSERT INTO oauth_clients (client_id, kind, name, redirect_uris) VALUES ('c1', 'registered', 'Claude', '[]');
      INSERT INTO api_keys (user_id, label, key_hash, prefix, scopes, client_id) VALUES
        (1, 'R', 'h1', 'p', ARRAY['studies:read', 'results:read'], NULL),
        (1, 'Claude', 'h2', 'p', ARRAY['studies:read', 'studies:write'], 'c1');
      INSERT INTO studies (name, public_id, key_scopes, ai_results_consent_at, ai_results_consent_by) VALUES
        ('consented', 'aaaaaaaaaaaa', DEFAULT, '2026-11-01', 1),
        ('plain', 'bbbbbbbbbbbb', DEFAULT, NULL, NULL),
        ('read only', 'cccccccccccc', ARRAY['studies:read', 'results:read'], '2026-11-01', 1);
    `);
    await migrate(db, "0010_key_audience");
    const keys = (await db.query("SELECT label, audience, scopes FROM api_keys ORDER BY id")).rows;
    expect(keys).toEqual([
      { label: "R", audience: "api", scopes: ["studies:read", "results:read", "units:read"] },
      { label: "Claude", audience: "mcp", scopes: ["studies:read", "studies:write", "studies:create"] },
    ]);
    const studies = (
      await db.query<{ name: string; ai_scopes: string[] }>("SELECT name, ai_scopes FROM studies ORDER BY id")
    ).rows;
    // Deploying by AI isn't carried over: it needs its own statement now
    expect(studies.map((s) => [s.name, s.ai_scopes])).toEqual([
      ["consented", ["studies:read", "studies:write", "units:read", "results:read"]],
      ["plain", ["studies:read", "studies:write"]],
      ["read only", []],
    ]);
    const consents = (await db.query("SELECT study_id, level, user_id FROM study_ai_consents ORDER BY level")).rows;
    expect(consents).toEqual([
      { study_id: 1, level: "results", user_id: 1 },
      { study_id: 1, level: "units", user_id: 1 },
    ]);
    await db.close();
  }, 30_000);
});
