import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Db } from "../db/index.js";
import { HttpError } from "../shared/http.js";
import { linkCoder, insertCoders } from "../shared/studyCoders.js";
import { emptyDb, query } from "./testDb.js";

// Inserting coders (shared/studyCoders.ts `insertCoders`): random ids and
// pseudo-IDs, tried again when the unique indexes say they are taken,
// without reading the study's pseudo-IDs; the order given; and a name,
// address or participant id that is taken refused as a conflict.

/** Pseudo-IDs to draw first (then random ones), and how often each draw had been taken. */
const queued: string[] = [];
const takenCounts: number[] = [];
vi.mock("../shared/pseudoIds.js", async (original) => {
  const actual = await original<typeof import("../shared/pseudoIds.js")>();
  return {
    ...actual,
    randomPseudoId: (taken = 0) => {
      takenCounts.push(taken);
      return queued.shift() ?? actual.randomPseudoId(taken);
    },
  };
});

let db: Db;
beforeEach(async () => {
  db = await emptyDb();
  queued.length = 0;
  takenCounts.length = 0;
  await query(db, "INSERT INTO studies (name, public_id, kind) VALUES ('s', 'aaaaaaaaaaaa', 'crowd')");
});

const pseudoIds = async () =>
  (await query<{ pseudoId: string }>(db, `SELECT pseudo_id AS "pseudoId" FROM coders ORDER BY created`)).map(
    (c) => c.pseudoId,
  );

describe("inserting coders", () => {
  it("draws a new pseudo-ID for a coder whose pseudo-ID the study has (ignoring case)", async () => {
    await insertCoders(db, 1, [{ joinedBy: "public" }]);
    const [first] = await pseudoIds();
    queued.push(first!.toUpperCase(), "fast blue heron");
    const [made] = await insertCoders(db, 1, [{ joinedBy: "public" }]);
    expect(made!.pseudoId).toBe("fast blue heron");
    expect(takenCounts.slice(-2)).toEqual([0, 1]);
  });

  it("makes a link's participant id the pseudo-ID; random words where it can't be one or is taken", async () => {
    const [panel] = await insertCoders(db, 1, [{ joinedBy: "participant_id", participantId: "P-1" }]);
    expect(panel!.pseudoId).toBe("P-1");
    queued.push("calm red fox");
    const [unfit] = await insertCoders(db, 1, [{ joinedBy: "participant_id", participantId: "a;b" }]);
    expect(unfit!.pseudoId).toBe("calm red fox");
    await query(db, "UPDATE coders SET pseudo_id = 'P-3' WHERE coder = $1", [unfit!.coder]);
    const [taken] = await insertCoders(db, 1, [{ joinedBy: "participant_id", participantId: "p-3" }]);
    expect(taken!.pseudoId).toMatch(/^[a-z]+ [a-z]+ [a-z]+$/);
  });

  it("keeps the order given, also when some had to be tried again", async () => {
    await insertCoders(db, 1, [{ joinedBy: "invited", name: "zed" }]);
    const [taken] = await pseudoIds();
    queued.push("p one", taken!, "p three", "p four");
    const names = ["e", "d", "c", "b"];
    await insertCoders(
      db,
      1,
      names.map((name) => ({ joinedBy: "invited" as const, name })),
    );
    const listed = await query<{ name: string }>(db, "SELECT name FROM coders ORDER BY created, coder");
    expect(listed.map((c) => c.name)).toEqual(["zed", ...names]);
  });

  it("refuses an email address or participant id another coder has: 409 coder_exists, nothing inserted", async () => {
    await insertCoders(db, 1, [
      { joinedBy: "invited", name: "Anna", email: "anna@uni.nl" },
      { joinedBy: "participant_id", participantId: "P-7" },
    ]);
    for (const coder of [
      { joinedBy: "invited" as const, name: "bob", email: "Anna@Uni.nl" },
      { joinedBy: "participant_id" as const, participantId: "p-7" },
    ]) {
      const refused = insertCoders(db, 1, [coder]);
      await expect(refused).rejects.toBeInstanceOf(HttpError);
      await expect(refused).rejects.toMatchObject({ status: 409, code: "coder_exists" });
    }
    expect(await pseudoIds()).toHaveLength(2);
  });

  it("the coder of a link's participant id is found, also in another case", async () => {
    const made = await linkCoder(db, 1, "P-7");
    expect(made).toMatchObject({ joinedBy: "participant_id", participantId: "P-7" });
    expect((await linkCoder(db, 1, "p-7")).coder).toBe(made.coder);
    // Without a participant id: a new coder each time
    const anyone = await linkCoder(db, 1, null);
    expect(anyone).toMatchObject({ joinedBy: "public", participantId: null });
    expect((await linkCoder(db, 1, null)).coder).not.toBe(anyone.coder);
  });
});
