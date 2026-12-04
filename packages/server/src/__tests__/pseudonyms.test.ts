import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { migrationsFolder } from "../db/index.js";
import {
  ADJECTIVES,
  ANIMALS,
  COLOURS,
  PLAIN_TRIES,
  randomCoderId,
  randomCoderIds,
  randomPseudonym,
} from "../shared/pseudonyms.js";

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
    const [adjective, colour, animal] = randomPseudonym().split(" ");
    expect([ADJECTIVES.includes(adjective!), COLOURS.includes(colour!), ANIMALS.includes(animal!)]).toEqual([
      true,
      true,
      true,
    ]);
  });

  it("is drawn at random; with a number once a coder's earlier ones were taken a few times", () => {
    const made = Array.from({ length: 200 }, () => randomPseudonym());
    expect(new Set(made).size).toBeGreaterThan(150);
    expect(made.every((p) => /^[a-z]+ [a-z]+ [a-z]+$/.test(p))).toBe(true);
    expect(randomPseudonym(PLAIN_TRIES - 1)).toMatch(/^[a-z]+ [a-z]+ [a-z]+$/);
    for (let taken = PLAIN_TRIES; taken < PLAIN_TRIES + 5; taken++)
      expect(randomPseudonym(taken)).toMatch(/^[a-z]+ [a-z]+ [a-z]+ \d+$/);
  });

  it("the migration that gave existing coders pseudonyms has the same lists", () => {
    const migration = readFileSync(join(migrationsFolder, "0002_release_0_10.sql"), "utf8");
    for (const words of [ADJECTIVES, COLOURS, ANIMALS])
      expect(migration.replace(/\s+/g, "")).toContain(words.map((w) => `'${w}'`).join(","));
  });
});
