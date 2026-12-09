import { DESIGN_FORMAT_VERSION } from "@annotinder/contracts";
import { beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../db/index.js";
import { upgradeDatabase } from "../db/upgrade.js";
import { emptyDb, query } from "./testDb.js";

let db: Database;
beforeEach(async () => {
  db = await emptyDb();
});

describe("upgrading a database after its migrations", () => {
  it("brings designs of an older format to the current one, deployed ones too", async () => {
    await query(db, "INSERT INTO studies (name, public_id) VALUES ('s', 'aaaaaaaaaaaa')");
    await query(
      db,
      `INSERT INTO design_versions (study_id, format_version, items, session, immutable)
       VALUES (1, 1, '[]', '{"invite":{"mode":"crowd","coderParam":{"param":"pid"}}}', true)`,
    );
    await upgradeDatabase(db);
    const [row] = await query<{ format: number; session: { invite: object } }>(
      db,
      "SELECT format_version AS format, session FROM design_versions",
    );
    expect(row!.format).toBe(DESIGN_FORMAT_VERSION);
    expect(row!.session.invite).toEqual({ mode: "crowd", participantParam: { param: "pid" } });
  });

  it("applies each data step once", async () => {
    await query(db, `INSERT INTO users (email, settings) VALUES ('a@b.nl', '{"keyMapping":"numpad","theme":"dark"}')`);
    await upgradeDatabase(db);
    expect(await query(db, "SELECT settings FROM users")).toEqual([
      { settings: { keyMapping: "numbers", theme: "dark" } },
    ]);
    // Recorded: a later start doesn't apply it again
    await query(db, `UPDATE users SET settings = '{"keyMapping":"numpad"}'`);
    await upgradeDatabase(db);
    expect(await query(db, "SELECT settings FROM users")).toEqual([{ settings: { keyMapping: "numpad" } }]);
  });

  it("gives a deployed study without an active link one; a study with one keeps it", async () => {
    await query(db, "INSERT INTO studies (name, public_id) VALUES ('a', 'aaaaaaaaaaaa'), ('b', 'bbbbbbbbbbbb')");
    await query(db, "INSERT INTO design_versions (study_id, format_version, items) VALUES (1, 3, '[]'), (2, 3, '[]')");
    await query(
      db,
      "INSERT INTO deployments (study_id, design_version_id, version, updated) VALUES (1, 1, 1, now()), (2, 2, 1, now())",
    );
    // a: only a retired link (a coder's own link); b: an active one
    await query(db, "INSERT INTO links (study_id, label, secret, retired_at) VALUES (1, 'anna', 'x', now())");
    await query(db, "INSERT INTO links (study_id, label, secret) VALUES (2, 'Open link', 'y')");
    await upgradeDatabase(db);
    const active = await query<{ study_id: number; secret: string }>(
      db,
      "SELECT study_id, secret FROM links WHERE retired_at IS NULL ORDER BY study_id",
    );
    expect(active).toEqual([
      { study_id: 1, secret: expect.stringMatching(/^[0-9a-f]{32}$/) },
      { study_id: 2, secret: "y" },
    ]);
  });
});
