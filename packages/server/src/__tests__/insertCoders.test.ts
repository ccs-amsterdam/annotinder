import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../db/index.js";
import { HttpError } from "../shared/http.js";
import { linkCoder, insertCoders } from "../shared/studyCoders.js";
import { emptyDb, query } from "./testDb.js";

// Inserting coders (shared/studyCoders.ts `insertCoders`): random ids and
// pseudonyms, tried again when the unique indexes say they are taken,
// without reading the study's pseudonyms; the order given; and a name,
// address or participant id that is taken refused as a conflict.

/** Pseudonyms to draw first (then random ones), and how often each draw had been taken. */
const queued: string[] = [];
const takenCounts: number[] = [];
vi.mock("../shared/pseudonyms.js", async (original) => {
  const actual = await original<typeof import("../shared/pseudonyms.js")>();
  return {
    ...actual,
    randomPseudonym: (taken = 0) => {
      takenCounts.push(taken);
      return queued.shift() ?? actual.randomPseudonym(taken);
    },
  };
});

let db: Db;
beforeEach(async () => {
  db = await emptyDb();
  queued.length = 0;
  takenCounts.length = 0;
  await query(db, "INSERT INTO studies (name, public_id) VALUES ('s', 'aaaaaaaaaaaa')");
});

const pseudonyms = async () =>
  (await query<{ pseudonym: string }>(db, "SELECT pseudonym FROM coders ORDER BY created")).map((c) => c.pseudonym);

describe("inserting coders", () => {
  it("draws a new pseudonym for a coder whose pseudonym the study has (ignoring case)", async () => {
    await insertCoders(db, 1, [{ distribution: "all", joinedBy: "public" }]);
    const [first] = await pseudonyms();
    queued.push(first!.toUpperCase(), "fast blue heron");
    const [made] = await insertCoders(db, 1, [
      { distribution: "all", joinedBy: "participant_id", participantId: "P1" },
    ]);
    expect(made!.pseudonym).toBe("fast blue heron");
    expect(takenCounts.slice(-2)).toEqual([0, 1]);
  });

  it("keeps the order given, also when some had to be tried again", async () => {
    await insertCoders(db, 1, [{ distribution: "all", joinedBy: "invited", name: "zed" }]);
    const [taken] = await pseudonyms();
    queued.push("p one", taken!, "p three", "p four");
    const names = ["e", "d", "c", "b"];
    await insertCoders(
      db,
      1,
      names.map((name) => ({ distribution: "all" as const, joinedBy: "invited" as const, name })),
    );
    const listed = await query<{ name: string }>(db, "SELECT name FROM coders ORDER BY created, coder");
    expect(listed.map((c) => c.name)).toEqual(["zed", ...names]);
  });

  it("refuses an email address or participant id another coder has: 409 coder_exists, nothing inserted", async () => {
    await insertCoders(db, 1, [
      { distribution: "all", joinedBy: "invited", name: "Anna", email: "anna@uni.nl" },
      { distribution: "all", joinedBy: "participant_id", participantId: "P-7" },
    ]);
    for (const coder of [
      { distribution: "all" as const, joinedBy: "invited" as const, name: "bob", email: "Anna@Uni.nl" },
      { distribution: "all" as const, joinedBy: "participant_id" as const, participantId: "p-7" },
    ]) {
      const refused = insertCoders(db, 1, [coder]);
      await expect(refused).rejects.toBeInstanceOf(HttpError);
      await expect(refused).rejects.toMatchObject({ status: 409, code: "coder_exists" });
    }
    expect(await pseudonyms()).toHaveLength(2);
  });

  it("the coder of a link's participant id is found, also in another case", async () => {
    const made = await linkCoder(db, 1, "P-7", "all");
    expect(made).toMatchObject({ distribution: "all", joinedBy: "participant_id", participantId: "P-7" });
    expect((await linkCoder(db, 1, "p-7", "all")).coder).toBe(made.coder);
    // Without a participant id: a new coder each time
    const anyone = await linkCoder(db, 1, null, "all");
    expect(anyone).toMatchObject({ distribution: "all", joinedBy: "public", participantId: null });
    expect((await linkCoder(db, 1, null, "all")).coder).not.toBe(anyone.coder);
  });
});
