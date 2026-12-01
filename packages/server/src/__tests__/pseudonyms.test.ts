import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { migrationsFolder } from "../db/index.js";
import { ADJECTIVES, ANIMALS, COLOURS, newPseudonym, randomCoderId, randomCoderIds } from "../shared/pseudonyms.js";

// Coders' random ids and pseudonyms (shared/pseudonyms.ts).

describe("a coder id", () => {
  it("is 8 characters without look-alikes (no 0, 1, l, o)", () => {
    for (let i = 0; i < 200; i++) expect(randomCoderId()).toMatch(/^[2-9a-km-np-z]{8}$/);
  });

  it("is drawn distinct within a batch", () => {
    expect(new Set(randomCoderIds(500)).size).toBe(500);
  });
});

describe("a pseudonym", () => {
  it("is an adjective, a colour and an animal from lists of about 40, 15 and 60 short words", () => {
    expect([ADJECTIVES.length, COLOURS.length, ANIMALS.length]).toEqual([40, 15, 60]);
    for (const word of [...ADJECTIVES, ...COLOURS, ...ANIMALS]) expect(word).toMatch(/^[a-z]{2,8}$/);
    const [adjective, colour, animal] = newPseudonym(new Set()).split(" ");
    expect([ADJECTIVES.includes(adjective!), COLOURS.includes(colour!), ANIMALS.includes(animal!)]).toEqual([
      true,
      true,
      true,
    ]);
  });

  it("is one the study doesn't use yet; a number only when every combination is used", () => {
    const used = new Set<string>();
    const made = Array.from({ length: 2000 }, () => newPseudonym(used));
    expect(new Set(made).size).toBe(2000);
    expect(made.every((p) => p.split(" ").length === 3)).toBe(true);
    const all = new Set(ADJECTIVES.flatMap((a) => COLOURS.flatMap((c) => ANIMALS.map((n) => `${a} ${c} ${n}`))));
    expect(newPseudonym(all)).toMatch(/^[a-z]+ [a-z]+ [a-z]+ 2$/);
  });

  it("the migration that gave existing coders pseudonyms has the same lists", () => {
    const migration = readFileSync(join(migrationsFolder, "0003_coder_ids.sql"), "utf8");
    for (const words of [ADJECTIVES, COLOURS, ANIMALS])
      expect(migration.replace(/\s+/g, "")).toContain(words.map((w) => `'${w}'`).join(","));
  });
});
