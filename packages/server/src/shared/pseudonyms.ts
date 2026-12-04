import { CODER_ID_ALPHABET, CODER_ID_LENGTH } from "@annotinder/contracts";

// Coders' random ids and pseudonyms (docs/coder-identity.md §2). An id is
// 8 characters without look-alikes, e.g. `k7m2q9xt`; a pseudonym three
// short words, an adjective, a colour and an animal, e.g. "fast blue
// heron": common, neutral words (none that read as a judgement of the
// person). The migration that gave existing coders pseudonyms
// (0002_release_0_10.sql) has a copy of these lists.

export const ADJECTIVES: readonly string[] = (
  "bold brave bright busy calm cool crisp eager early fair fast fresh gentle glad grand happy jolly " +
  "keen kind light little lucky merry mild neat noble old proud quick quiet round shy small snowy " +
  "spotted steady striped sunny swift young"
).split(" ");

export const COLOURS: readonly string[] =
  "amber black blue brown coral gold green grey jade lilac olive pink red silver white".split(" ");

export const ANIMALS: readonly string[] = (
  "ant badger bat bear beaver bee bison crab crane crow deer dolphin dove duck eagle elk falcon finch " +
  "fox frog gecko goat goose gull hare hawk heron horse ibis koala lark lemur lion llama lynx moose " +
  "moth newt otter owl panda puffin quail raven robin salmon seal shark snail sparrow squid swan tiger " +
  "trout turtle whale wolf wren yak zebra"
).split(" ");

/** How many pseudonyms there are without a number. */
const COMBINATIONS = ADJECTIVES.length * COLOURS.length * ANIMALS.length;

/** A random whole number from 0 up to `n`. */
function randomBelow(n: number): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]! % n;
}

/** A random coder id: `CODER_ID_LENGTH` characters of `CODER_ID_ALPHABET` (32 of them, so a byte's last 5 bits). */
export function randomCoderId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODER_ID_LENGTH));
  return [...bytes].map((b) => CODER_ID_ALPHABET[b % CODER_ID_ALPHABET.length]).join("");
}

/** `n` random coder ids, none twice. */
export function randomCoderIds(n: number): string[] {
  const ids = new Set<string>();
  while (ids.size < n) ids.add(randomCoderId());
  return [...ids];
}

/** The pseudonym of a combination's number (0 up to `COMBINATIONS`). */
function pseudonymOf(k: number): string {
  const adjective = ADJECTIVES[k % ADJECTIVES.length];
  const colour = COLOURS[Math.floor(k / ADJECTIVES.length) % COLOURS.length];
  const animal = ANIMALS[Math.floor(k / (ADJECTIVES.length * COLOURS.length))];
  return `${adjective} ${colour} ${animal}`;
}

/** Pseudonyms of the three words that were taken before one with a number is drawn. */
export const PLAIN_TRIES = 3;

/**
 * A random pseudonym for a coder whose last `taken` ones were the study's
 * already (the unique index says so: the study's pseudonyms are never all
 * read). After `PLAIN_TRIES` such, as in a study that uses most
 * combinations, one with a number after it, from a range that grows with
 * each try.
 */
export function randomPseudonym(taken = 0): string {
  const name = pseudonymOf(randomBelow(COMBINATIONS));
  return taken < PLAIN_TRIES ? name : `${name} ${2 + randomBelow(100 * 2 ** (taken - PLAIN_TRIES))}`;
}
