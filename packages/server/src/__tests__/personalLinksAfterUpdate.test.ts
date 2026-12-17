import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { migrationsFolder, onPglite, type Db } from "../db/index.js";
import { upgradeDatabase } from "../db/upgrade.js";
import { ensureUser } from "../shared/accounts.js";
import { createSession } from "../shared/sessions.js";
import { coderKey } from "../runtime/session.js";

// A team's coders of 0.10.1 without an address, who coded through their
// personal links, after the update (docs/coder-identity.md §5): Carl opens
// his old link on a new device, Dana her study on the device she coded on.
// Each signs in, joins, and goes on with their session.

const STUDY = "aaaaaaaaaaaa";
let client: PGlite;
let db: Db;
let server: ReturnType<typeof createApp>;

async function migrate(tag: string): Promise<void> {
  const text = readFileSync(join(migrationsFolder, `${tag}.sql`), "utf8");
  for (const statement of text.split("--> statement-breakpoint")) if (statement.trim()) await client.exec(statement);
}

beforeAll(async () => {
  client = await PGlite.create();
  const { entries } = JSON.parse(readFileSync(join(migrationsFolder, "meta", "_journal.json"), "utf8")) as {
    entries: { tag: string }[];
  };
  const tags = entries.map((e) => e.tag);
  const release = tags.indexOf("0003_release_0_11");
  for (const tag of tags.slice(0, release)) await migrate(tag);
  const perCoder = JSON.stringify({ invite: { mode: "coders", link: "per_coder" } });
  await client.exec(`
    INSERT INTO studies (name, public_id, coder_kind) VALUES ('experts', '${STUDY}', 'expert');
    INSERT INTO design_versions (study_id, format_version, items, session) VALUES (1, 2, '[]', '${perCoder}');
    INSERT INTO deployments (study_id, design_version_id, version, updated) VALUES (1, 1, 1, now());
    INSERT INTO links (study_id, label, secret, params) VALUES
      (1, 'carl1234', 'carl-secret', '{"coder": "carl1234"}'), (1, 'dana1234', 'dana-secret', '{"coder": "dana1234"}');
    INSERT INTO coders (study_id, coder, kind, pseudonym, name, email) VALUES
      (1, 'carl1234', 'expert', 'p1', 'Carl', NULL), (1, 'dana1234', 'expert', 'p2', 'Dana', NULL);
    INSERT INTO coder_sessions (study_id, link_id, coder, session) VALUES
      (1, 1, 'carl1234', '{"coder": "carl1234"}'), (1, 2, 'dana1234', '{"coder": "dana1234"}');
    INSERT INTO session_devices (study_id, session_id, key_hash) VALUES (1, 2, '${await coderKey("dana-device", STUDY)}');
  `);
  for (const tag of tags.slice(release)) await migrate(tag);
  db = onPglite(client);
  await upgradeDatabase(db);
  server = createApp(db, { secret: "test-secret" });
}, 60_000);

afterAll(() => client.close());

/** A request of the coder API, with these cookies. */
async function call(
  path: string,
  cookies: Record<string, string>,
  headers: Record<string, string> = {},
  method = "GET",
) {
  const cookie = Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
  const res = await server.request(`/api${path}`, {
    method,
    headers: { "content-type": "application/json", "x-annotinder": "1", ...(cookie ? { cookie } : {}), ...headers },
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> & { code?: string } };
}

const loginCookie = async (email: string) => {
  const user = await ensureUser(db, email);
  return createSession(db, user.id, { mfa: false, authTime: null, issuer: "https://idp.test" });
};

describe("after the update, a coder without an address who coded by their personal link", () => {
  it("claims through the old link: sign in, join, and go on in their session", async () => {
    const old = { "x-link-secret": "carl-secret" };
    expect(await call(`/d/${STUDY}/session`, {}, old)).toMatchObject({ status: 409, body: { code: "claim_link" } });
    const session = await loginCookie("carl@uni.nl");
    const joined = await server.request("/api/coder/join", {
      method: "POST",
      headers: { "content-type": "application/json", "x-annotinder": "1", cookie: `annotinder_session=${session}` },
      body: JSON.stringify({ deployment: STUDY, token: "carl-secret" }),
    });
    expect(joined.status, await joined.clone().text()).toBe(200);
    const { link } = (await joined.json()) as { link: string };
    const opened = await call(`/d/${STUDY}/session`, { annotinder_session: session }, { "x-link-secret": link });
    expect(opened).toMatchObject({ status: 200, body: { session: { coder: "carl1234" } } });
    // Once: the old link claims no more
    expect((await call(`/d/${STUDY}/session`, {}, old)).body.code).not.toBe("claim_link");
  });

  it("claims on the device they coded on, which lists the study on its Code page", async () => {
    const device = { annotinder_device: "dana-device" };
    expect(await call(`/d/${STUDY}/summary`, device)).toMatchObject({ status: 200, body: { kind: "team" } });
    expect(await call(`/d/${STUDY}/session`, device)).toMatchObject({ status: 409, body: { code: "claim_device" } });
    const signedIn = { ...device, annotinder_session: await loginCookie("dana@uni.nl") };
    expect(await call(`/d/${STUDY}/claim`, signedIn, {}, "POST")).toMatchObject({ status: 200 });
    expect(await call(`/d/${STUDY}/session`, device)).toMatchObject({
      status: 200,
      body: { session: { coder: "dana1234" } },
    });
  });
});
