import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { migrationsFolder } from "../db/index.js";

// Released migrations never change (docs/hosting.md, "Updating"): servers
// that ran them won't run them again, so an edit would never reach them. A
// schema change is a new migration (`pnpm db:generate`), added below once
// it is released, with its time in the journal: a server runs the migrations
// whose time is later than that of the last one it ran, so a changed time
// makes it run released ones again.
const RELEASED: Record<string, { hash: string; when: number }> = {
  "0000_init": { hash: "0eaeffd84d6288f2f060ba02c7f082639bfa0dc3deeda1a56dc0b826e43e7fbb", when: 1795600687602 },
  "0001_seed": { hash: "e8b3b20543337d7b22efe01b9edca8497bd5a909d0b6989beb46da142f714f33", when: 1795600689350 },
  "0002_release_0_10": {
    hash: "2c76f3fda9a1993d690c50ccb89521137399d98a4e336ce25815b0b7b1f31e67",
    when: 1796386488253,
  },
};

const sha256 = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");

describe("released migrations", () => {
  it("are unchanged", () => {
    for (const [tag, { hash }] of Object.entries(RELEASED))
      expect(sha256(join(migrationsFolder, `${tag}.sql`)), `${tag}.sql was edited`).toBe(hash);
  });

  it("come first in the journal, in order, at their times", () => {
    const journal = JSON.parse(readFileSync(join(migrationsFolder, "meta", "_journal.json"), "utf8")) as {
      entries: { tag: string; when: number }[];
    };
    const released = Object.entries(RELEASED).map(([tag, { when }]) => ({ tag, when }));
    expect(journal.entries.slice(0, released.length).map(({ tag, when }) => ({ tag, when }))).toEqual(released);
  });
});
