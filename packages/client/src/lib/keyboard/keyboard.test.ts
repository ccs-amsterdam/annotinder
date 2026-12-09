import { describe, expect, it, vi } from "vitest";
import { KeyController, PRIORITY, type KeyPress } from "./controller";
import { numbersMapping, targetForKey } from "./mappings";

const press = (key: string, mods: Partial<KeyPress> = {}): KeyPress => ({
  key,
  shiftKey: false,
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  ...mods,
});

describe("the key controller", () => {
  it("offers a key to the scopes by priority, the latest first among equals, until one uses it", () => {
    const keys = new KeyController();
    const seen: string[] = [];
    const scope = (name: string, uses: string) => (p: KeyPress) => {
      seen.push(name);
      return p.key === uses;
    };
    keys.add(scope("field", "1"), { priority: PRIORITY.field });
    const removeEditor = keys.add(scope("editor", "e"), { priority: PRIORITY.editor });
    keys.add(scope("newer field", "2"), { priority: PRIORITY.field });
    expect(keys.dispatch(press("1"))).toBe(true);
    expect(seen).toEqual(["editor", "newer field", "field"]);
    seen.length = 0;
    removeEditor();
    expect(keys.dispatch(press("x"))).toBe(false);
    expect(seen).toEqual(["newer field", "field"]);
  });

  it("an exclusive scope (an open menu) keeps the keys it doesn't use from the scopes below", () => {
    const keys = new KeyController();
    const field = vi.fn(() => true);
    keys.add(field);
    const closeMenu = keys.add(() => false, { priority: PRIORITY.menu, exclusive: true });
    expect(keys.dispatch(press("1"))).toBe(false);
    expect(field).not.toHaveBeenCalled();
    closeMenu();
    expect(keys.dispatch(press("1"))).toBe(true);
  });
});

describe("the numbers mapping", () => {
  const targets = (n: number) => Array.from({ length: n }, (_, i) => ({ label: `option ${i}` }));

  it("gives 1 to 9 to the first nine options", () => {
    expect(numbersMapping.assign(targets(3))).toEqual(["1", "2", "3"]);
    expect(numbersMapping.assign(targets(11)).slice(8)).toEqual(["9", null, null]);
  });

  it("finds the option of a key, an extra key too, never a disabled one", () => {
    const group = [{ label: "a", keys: ["ArrowLeft"] }, { label: "b", disabled: true }, { label: "c" }];
    expect(targetForKey(numbersMapping, group, "3")).toBe(2);
    expect(targetForKey(numbersMapping, group, "ArrowLeft")).toBe(0);
    expect(targetForKey(numbersMapping, group, "2")).toBe(-1);
    expect(targetForKey(numbersMapping, group, "x")).toBe(-1);
  });
});

describe("the leader key and special answers' keys", () => {
  const press = (key: string, more: object = {}) =>
    ({ key, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...more }) as never;

  it("/ on either keyboard is the leader; the next key is a command, as its Ctrl press", async () => {
    const { isLeader, leaderCommand } = await import("./leader");
    expect(isLeader(press("/", { code: "Slash" }))).toBe(true);
    expect(isLeader(press("/", { code: "NumpadDivide" }))).toBe(true);
    // AZERTY: the key where / is on a US keyboard types something else, but it's the same key
    expect(isLeader(press(":", { code: "Slash" }))).toBe(true);
    expect(isLeader(press("/", { code: "Slash", ctrlKey: true }))).toBe(false);
    expect(leaderCommand(press("Enter"))).toMatchObject({ key: "Enter", ctrlKey: true });
    expect(leaderCommand(press("4", { code: "Numpad4" }))).toMatchObject({ key: "ArrowLeft", ctrlKey: true });
    expect(leaderCommand(press("ArrowRight"))).toMatchObject({ key: "ArrowRight", ctrlKey: true });
    expect(leaderCommand(press(" ", { code: "Space" }))).toMatchObject({ key: " ", ctrlKey: true });
    expect(leaderCommand(press("x"))).toBeNull();
  });

  it("0 is the first special answer, - (or .) the second: plain, after the leader, or with Ctrl", async () => {
    const { leaderCommand } = await import("./leader");
    const { specialOfCommand, specialOfPlainKey, specialKey } = await import("./commands");
    expect(specialOfCommand(leaderCommand(press("0", { code: "Numpad0" }))!)).toBe(0);
    expect(specialOfCommand(leaderCommand(press("-", { code: "Minus" }))!)).toBe(1);
    expect(specialOfCommand(leaderCommand(press(".", { code: "NumpadDecimal" }))!)).toBe(1);
    expect(specialOfCommand(press("-", { ctrlKey: true, code: "Minus" }))).toBe(1);
    expect(specialOfCommand(press("0"))).toBeNull();
    expect(specialOfPlainKey(press("0", { code: "Digit0" }))).toBe(0);
    expect(specialOfPlainKey(press(".", { code: "NumpadDecimal" }))).toBe(1);
    expect(specialOfPlainKey(press("7"))).toBeNull();
    expect(specialKey(1)).toBe("-");
    expect(specialKey(1, true)).toBe(".");
  });
});

describe("moving focus with the arrow keys", () => {
  const rect = (left: number, top: number, width = 40, height = 20) =>
    ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

  it("goes to the nearest target ahead, preferring the same row or column", async () => {
    const { nearest } = await import("./focus");
    // A 3 x 2 grid: (0,0) (50,0) (100,0) / (0,30) (50,30) (100,30)
    const grid = [rect(50, 0), rect(100, 0), rect(0, 30), rect(50, 30), rect(100, 30)].map((r) => ({ rect: r }));
    const from = rect(0, 0);
    expect(nearest(from, grid, "right")).toBe(0);
    expect(nearest(from, grid, "down")).toBe(2);
    expect(nearest(from, grid, "left")).toBe(-1);
    expect(nearest(from, grid, "up")).toBe(-1);
  });
});

describe("the other mappings", () => {
  it("numbers: a layout's own keys (the numpad layout's 7 8 9 at the top), else 1 to 9", async () => {
    const { keysOf, numbersMapping, NUMPAD_KEYS } = await import("./mappings");
    const numpad = Array.from({ length: 5 }, (_, i) => ({ label: `${i}`, layoutKey: NUMPAD_KEYS[i] }));
    expect(keysOf(numbersMapping, numpad)).toEqual(["7", "8", "9", "4", "5"]);
    expect(keysOf(numbersMapping, [{ label: "a" }, { label: "b" }])).toEqual(["1", "2"]);
  });

  it("letters: the home row first; beyond 26 options numbers", async () => {
    const { keysOf, lettersMapping, labelKeys } = await import("./mappings");
    const labelled = (...labels: string[]) => labels.map((label) => ({ label }));
    // Each label's shortest start no other label shares
    expect(keysOf(lettersMapping, labelled("hello", "hi", "bye"))).toEqual(["he", "hi", "b"]);
    expect(keysOf(lettersMapping, labelled("Positive", "Négatif"))).toEqual(["p", "n"]);
    // A label that starts another: numbers instead
    expect(labelKeys(["no", "none"])).toBeNull();
    expect(keysOf(lettersMapping, labelled("no", "none"))).toEqual(["1", "2"]);
  });

  it("type to filter: a word of the label starts with what was typed", async () => {
    const { labelMatches } = await import("./mappings");
    expect(labelMatches("Human interest", "int")).toBe(true);
    expect(labelMatches("Human interest", "hu")).toBe(true);
    expect(labelMatches("Économie", "eco")).toBe(true);
    expect(labelMatches("Politics", "lit")).toBe(false);
    expect(labelMatches("Anything", "")).toBe(true);
  });
});
