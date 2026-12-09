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
});
