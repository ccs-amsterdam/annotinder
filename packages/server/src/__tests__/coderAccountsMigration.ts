import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "vitest";
import { migrationsFolder } from "../db/index.js";
import { sha256Hex } from "../shared/crypto.js";

// Migrations 0015 and 0016 on a database 0.10.1 left: a team's coders are
// linked to logins (docs/coder-identity.md §2), those with a session have
// joined, studies get a contact person, and the users who share a study
// are connected (§5). Run on PGlite (migrations.test.ts) and on a real
// Postgres (migrations.pg.test.ts).

/** Runs SQL text without parameters (statements separated as in a migration), giving the last statement's rows. */
export type Exec = (text: string) => Promise<Record<string, unknown>[]>;

const tags = () =>
  (
    JSON.parse(readFileSync(join(migrationsFolder, "meta", "_journal.json"), "utf8")) as {
      entries: { tag: string }[];
    }
  ).entries.map((e) => e.tag);

async function migrate(exec: Exec, tag: string): Promise<void> {
  const text = readFileSync(join(migrationsFolder, `${tag}.sql`), "utf8");
  for (const statement of text.split("--> statement-breakpoint")) if (statement.trim()) await exec(statement);
}

/** 0.10.1's migrations, its rows, every later migration, and what 0015 and 0016 made of them. */
export async function teamsFrom0101(exec: Exec): Promise<void> {
  const all = tags();
  const release = all.indexOf("0003_release_0_11");
  for (const tag of all.slice(0, release)) await migrate(exec, tag);
  await exec(`
    INSERT INTO studies (name, public_id, coder_kind) VALUES ('experts', 'aaaaaaaaaaaa', 'expert'),
      ('crowd', 'bbbbbbbbbbbb', 'crowd'), ('more', 'cccccccccccc', 'expert');
    INSERT INTO users (email, registered_at, last_login_at) VALUES
      ('anna@uni.nl', now(), now() - interval '1 year'), ('anna@uni.nl', now(), now()), ('dora@uni.nl', NULL, NULL),
      ('res@uni.nl', now(), now()), ('col@uni.nl', now(), now());
    UPDATE studies SET owner_id = 4 WHERE id IN (1, 3);
    INSERT INTO roles (role, study_id, user_id) VALUES ('ADMIN', 1, 4), ('WRITE', 1, 5), ('ADMIN', 3, 5);
    INSERT INTO links (study_id, label, secret) VALUES (1, 'Open link', 'secret1');
    INSERT INTO links (study_id, label, secret, params, revoked_at) VALUES
      (1, 'carl1234', 'carl-secret', '{"coder": "carl1234"}', NULL), (1, 'bob12345', 'bob-secret', '{"coder": "bob12345"}', NULL),
      (1, 'eve12345', 'eve-secret', '{"coder": "eve12345"}', now());
    INSERT INTO coders (study_id, coder, kind, pseudonym, name, email) VALUES
      (1, 'anna1234', 'expert', 'p1', 'Anna', 'anna@uni.nl'), (1, 'bob12345', 'expert', 'p2', 'Bob', 'bob@uni.nl'),
      (1, 'carl1234', 'expert', 'p3', 'Carl', NULL), (1, 'dora1234', 'expert', 'p4', 'Dora', 'dora@uni.nl'),
      (1, 'eve12345', 'expert', 'p5', 'Eve', NULL),
      (2, 'anon1234', 'crowd', 'p1', NULL, NULL), (3, 'bob67890', 'expert', 'p1', 'Bob', 'bob@uni.nl');
    INSERT INTO coder_sessions (study_id, link_id, coder, created) VALUES (1, 1, 'anna1234', '2026-01-02T03:04:05Z');
  `);
  for (const tag of all.slice(release)) await migrate(exec, tag);
  const linked = await exec(`
    SELECT c.study_id, c.coder, u.id AS user_id, u.email, u.registered_at IS NOT NULL AS registered
    FROM coders c LEFT JOIN users u ON u.id = c.user_id ORDER BY c.study_id, c.coder`);
  const link = (
    study_id: number,
    coder: string,
    user_id: number | null,
    email: string | null,
    registered: boolean,
  ) => ({
    study_id,
    coder,
    user_id,
    email,
    registered,
  });
  // Anna is her most recently active account; Bob a new shadow user, the same in both studies
  expect(linked).toEqual([
    link(1, "anna1234", 2, "anna@uni.nl", true),
    link(1, "bob12345", 6, "bob@uni.nl", false),
    link(1, "carl1234", null, null, false),
    link(1, "dora1234", 3, "dora@uni.nl", false),
    link(1, "eve12345", null, null, false),
    link(2, "anon1234", null, null, false),
    link(3, "bob67890", 6, "bob@uni.nl", false),
  ]);
  expect(await exec(`SELECT count(*)::int AS n FROM users`)).toEqual([{ n: 6 }]);
  await joinedWithSessions(exec);
  await personalLinksClaim(exec);
}

/**
 * 0015: a live personal link of a coder linked to no login is their claim link for 90 days (its hash; the link
 * gets another secret). Bob is linked to his address's login, Eve's link was revoked: nothing for them.
 */
async function personalLinksClaim(exec: Exec): Promise<void> {
  const claims = await exec(`SELECT coder, claim_key_hash AS hash,
      round(extract(epoch FROM claim_expires_at - now()) / 86400) AS days FROM coders WHERE claim_key_hash IS NOT NULL`);
  expect(claims).toEqual([{ coder: "carl1234", hash: sha256Hex("carl-secret"), days: expect.anything() }]);
  expect(Number(claims[0]!.days)).toBe(90);
  const secrets = (await exec(`SELECT secret FROM links ORDER BY id`)).map((r) => r.secret);
  expect(secrets).toEqual(["secret1", expect.not.stringMatching(/^carl-secret$/), "bob-secret", "eve-secret"]);
  expect(await exec(`SELECT to_regclass('personal_links') AS t`)).toEqual([{ t: null }]);
}

/** 0016: a coder with a session joined when it started; the creator (else the first ADMIN) is the contact person; connections. */
async function joinedWithSessions(exec: Exec): Promise<void> {
  expect(await exec(`SELECT coder, joined_at FROM coders WHERE joined_at IS NOT NULL`)).toEqual([
    { coder: "anna1234", joined_at: new Date("2026-01-02T03:04:05Z") },
  ]);
  // Study 3's creator has no role there: its first ADMIN; a crowd without roles has none. Nothing shows a crowd's.
  expect(await exec(`SELECT id, contact_user_id, show_contact FROM studies ORDER BY id`)).toEqual([
    { id: 1, contact_user_id: 4, show_contact: false },
    { id: 2, contact_user_id: null, show_contact: false },
    { id: 3, contact_user_id: 5, show_contact: false },
  ]);
  // Anna joined study 1, whose researchers are res and col; Bob and Dora have no login, Carl no account
  expect(await exec(`SELECT user_a, user_b FROM connections ORDER BY user_a, user_b`)).toEqual([
    { user_a: 2, user_b: 4 },
    { user_a: 2, user_b: 5 },
    { user_a: 4, user_b: 5 },
  ]);
}
