import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect } from "vitest";
import { migrationsFolder } from "../db/index.js";

// Migration 0015 links a team's coders to logins (docs/coder-identity.md §2),
// on a database 0.10.1 left: run on PGlite (migrations.test.ts) and on a
// real Postgres (migrations.pg.test.ts).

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

/** 0.10.1's migrations, its rows, every later migration, and what 0015 linked. */
export async function linksCodersFrom0101(exec: Exec): Promise<void> {
  const all = tags();
  const release = all.indexOf("0003_release_0_11");
  for (const tag of all.slice(0, release)) await migrate(exec, tag);
  await exec(`
    INSERT INTO studies (name, public_id, coder_kind) VALUES ('experts', 'aaaaaaaaaaaa', 'expert'),
      ('crowd', 'bbbbbbbbbbbb', 'crowd'), ('more', 'cccccccccccc', 'expert');
    INSERT INTO users (email, registered_at, last_login_at) VALUES
      ('anna@uni.nl', now(), now() - interval '1 year'), ('anna@uni.nl', now(), now()), ('dora@uni.nl', NULL, NULL);
    INSERT INTO coders (study_id, coder, kind, pseudonym, name, email) VALUES
      (1, 'anna1234', 'expert', 'p1', 'Anna', 'anna@uni.nl'), (1, 'bob12345', 'expert', 'p2', 'Bob', 'bob@uni.nl'),
      (1, 'carl1234', 'expert', 'p3', 'Carl', NULL), (1, 'dora1234', 'expert', 'p4', 'Dora', 'dora@uni.nl'),
      (2, 'anon1234', 'crowd', 'p1', NULL, NULL), (3, 'bob67890', 'expert', 'p1', 'Bob', 'bob@uni.nl');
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
    link(1, "bob12345", 4, "bob@uni.nl", false),
    link(1, "carl1234", null, null, false),
    link(1, "dora1234", 3, "dora@uni.nl", false),
    link(2, "anon1234", null, null, false),
    link(3, "bob67890", 4, "bob@uni.nl", false),
  ]);
  expect(await exec(`SELECT count(*)::int AS n FROM users`)).toEqual([{ n: 4 }]);
}
