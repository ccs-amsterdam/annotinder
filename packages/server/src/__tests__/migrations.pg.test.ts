import pg from "pg";
import { describe, it } from "vitest";
import { linksCodersFrom0101 } from "./coderAccountsMigration.js";

// The migrations on a real Postgres: run with TEST_DATABASE_URL, a scratch
// server (`pnpm test:pg`). Skipped without it.

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("migrations on Postgres", () => {
  it("0.11 links a team's coders to the login of their address: its account, else a shadow user", async () => {
    const name = `annotinder_migrations_test_${process.pid}`;
    const admin = new pg.Client({ connectionString: url });
    await admin.connect();
    await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${name}`);
    const own = new URL(url!);
    own.pathname = `/${name}`;
    const client = new pg.Client({ connectionString: own.toString() });
    await client.connect();
    try {
      await linksCodersFrom0101(async (text) => {
        const results = (await client.query(text)) as pg.QueryResult | pg.QueryResult[];
        return (Array.isArray(results) ? results.at(-1)! : results).rows as Record<string, unknown>[];
      });
    } finally {
      await client.end();
      await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.end();
    }
  }, 60_000);
});
