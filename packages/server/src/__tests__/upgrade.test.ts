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
  it("brings designs of an older format to the current one, deployed ones too; their invitation gives a crowd its participant id", async () => {
    await query(db, "INSERT INTO studies (name, public_id, kind) VALUES ('s', 'aaaaaaaaaaaa', 'crowd')");
    await query(
      db,
      `INSERT INTO design_versions (study_id, format_version, items, session, immutable)
       VALUES (1, 1, '[]', '{"invite":{"mode":"crowd","coderParam":{"param":"pid"}}}', true)`,
    );
    await upgradeDatabase(db);
    expect(await query(db, "SELECT format_version AS format, session FROM design_versions")).toEqual([
      { format: DESIGN_FORMAT_VERSION, session: {} },
    ]);
    expect(await query(db, "SELECT kind, participant_param FROM studies")).toEqual([
      { kind: "crowd", participant_param: { param: "pid" } },
    ]);
  });

  it("gives a check of a format 4 design the message and redirect of the end item it named", async () => {
    await query(db, "INSERT INTO studies (name, public_id, kind) VALUES ('s', 'aaaaaaaaaaaa', 'crowd')");
    const loop = {
      type: "unit_loop",
      id: "loop_1",
      units: { goldCheck: { questions: ["q"], health: { start: 2, wrong: -1, end: "out" } } },
      children: [],
    };
    const end = { type: "end", name: "out", outcome: "screenout", message: "Thank you.", redirectSetting: "panel" };
    await query(db, "INSERT INTO design_versions (study_id, format_version, items) VALUES (1, 4, $1)", [
      JSON.stringify([loop, end]),
    ]);
    await upgradeDatabase(db);
    const [row] = await query<{ items: [{ units: { checkAnswers: { health: object } } }, object] }>(
      db,
      "SELECT items FROM design_versions",
    );
    expect(row!.items[0].units.checkAnswers.health).toEqual({
      start: 2,
      wrong: -1,
      message: "Thank you.",
      redirectSetting: "panel",
    });
    expect(row!.items[1]).toEqual({ type: "coder_block", children: [end] });
  });

  it("makes format 5 Random groups that took their groups from the units a group set of their name", async () => {
    await query(db, "INSERT INTO studies (name, public_id, kind) VALUES ('s', 'aaaaaaaaaaaa', 'crowd')");
    await query(
      db,
      `INSERT INTO unit_sets (study_id, live, grp, name) VALUES
         (1, true, 'condition_set', 'b'), (1, true, 'condition_set', 'a'), (1, true, 'part_set', 'p'),
         (1, false, 'condition_set', 'c')`,
    );
    await query(db, "INSERT INTO units (study_id, external_id, in_draft) VALUES (1, 'u1', true)");
    await query(db, "INSERT INTO unit_set_members (set_id, unit_id) VALUES (4, 1)");
    const groups = {
      type: "experiment",
      name: "set",
      variable: { type: "experiment", draw: "balanced", selectsUnits: true },
    };
    const loop = { type: "unit_loop", id: "loop_1", children: [] };
    const items = JSON.stringify([groups, loop]);
    // Listed groups gave weights: the other condition sets were groups too
    const weighted = { ...groups, variable: { ...groups.variable, options: [{ value: "b", weight: 2 }] } };
    await query(
      db,
      "INSERT INTO design_versions (study_id, format_version, items) VALUES (1, 5, $1), (1, 5, $1), (1, 5, $2)",
      [items, JSON.stringify([weighted, loop])],
    );
    await query(
      db,
      `INSERT INTO deployments (study_id, design_version_id, version, updated, distribution)
       VALUES (1, 1, 1, now(), '{"mode":"all"}')`,
    );
    await upgradeDatabase(db);
    // The deployed design's groups from the deployed sets; the latest design's from the draft's, after the listed ones
    expect(
      await query(db, "SELECT live, grp, name FROM unit_sets WHERE grp <> 'part_set' ORDER BY live, name"),
    ).toEqual([
      { live: false, grp: "set", name: "b" },
      { live: false, grp: "set", name: "c" },
      { live: true, grp: "set", name: "a" },
      { live: true, grp: "set", name: "b" },
    ]);
    // c's units came along
    expect(
      await query(db, "SELECT s.name FROM unit_set_members m JOIN unit_sets s ON s.id = m.set_id WHERE s.grp = 'set'"),
    ).toEqual([{ name: "c" }]);
    const designs = await query<{ items: unknown[]; units: { fields: unknown[] } | null }>(
      db,
      "SELECT items, units FROM design_versions ORDER BY id",
    );
    // The Random groups go; the group set is no unit field
    expect(designs.map((d) => d.items.map((i) => (i as { type: string }).type))).toEqual([
      ["unit_loop"],
      ["unit_loop"],
      ["unit_loop"],
    ]);
    expect(designs.map((d) => d.units?.fields ?? [])).toEqual([[], [], []]);
  });

  it("makes a loop's divided units of an older design the study's distribution, the draft's and the deployed one", async () => {
    await query(db, "INSERT INTO studies (name, public_id, kind) VALUES ('s', 'aaaaaaaaaaaa', 'crowd')");
    const loop = (until: object) =>
      JSON.stringify([
        { type: "unit_loop", id: "l", children: [], units: { divide: { codersPerUnit: { max: 4 }, until } } },
      ]);
    await query(
      db,
      `INSERT INTO design_versions (study_id, format_version, items, immutable)
       VALUES (1, 2, '${loop({ agree: 2, on: "topic" })}', true), (1, 2, '${loop({ agree: 3, on: "tone" })}', false)`,
    );
    await query(
      db,
      `INSERT INTO deployments (study_id, design_version_id, version, updated, distribution)
       VALUES (1, 1, 1, now(), '{"mode":"all"}')`,
    );
    await upgradeDatabase(db);
    const divided = (agree: number) => ({
      mode: "divided",
      // Format 2's default priority (cover): one window of all units; the agreeing coders are the least
      divide: { codersPerUnit: { min: agree, max: 4 } },
    });
    expect(await query(db, "SELECT distribution FROM deployments")).toEqual([{ distribution: divided(2) }]);
    expect(await query(db, "SELECT distribution FROM studies")).toEqual([{ distribution: divided(3) }]);
    // "until coders agree" is a stop item in the loop
    const [first] = await query<{ items: { children: unknown[] }[] }>(
      db,
      "SELECT items FROM design_versions ORDER BY id",
    );
    expect(first.items[0].children).toEqual([
      // The defaults of then spelled out (design format 14)
      {
        type: "stop",
        reason: "agreed",
        when: [{ question: "topic", agree: 2 }],
        scope: { for: "everyone", blocks: "this" },
      },
    ]);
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
    await query(
      db,
      "INSERT INTO studies (name, public_id, kind) VALUES ('a', 'aaaaaaaaaaaa', 'crowd'), ('b', 'bbbbbbbbbbbb', 'crowd')",
    );
    await query(db, "INSERT INTO design_versions (study_id, format_version, items) VALUES (1, 3, '[]'), (2, 3, '[]')");
    await query(
      db,
      `INSERT INTO deployments (study_id, design_version_id, version, updated, distribution)
       VALUES (1, 1, 1, now(), '{"mode":"all"}'), (2, 2, 1, now(), '{"mode":"all"}')`,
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
