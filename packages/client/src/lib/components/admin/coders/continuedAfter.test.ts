import { describe, expect, it } from "vitest";
import { continuedAfter } from "./continuedAfter";

const first = new Date("2026-03-12T10:00:00Z");
const ended = (at: Date) => ({ at, outcome: "complete" }) as NonNullable<Parameters<typeof continuedAfter>[0]["ended"]>;

describe("a session that was reopened", () => {
  it("says when it was first finished: answers after that were made on reopening", () => {
    const day = first.toLocaleDateString(undefined, { dateStyle: "medium" });
    expect(continuedAfter({ firstCompleted: first, ended: null })).toBe(`finished on ${day}, continued after`);
    expect(continuedAfter({ firstCompleted: first, ended: ended(new Date("2026-03-14T10:00:00Z")) })).toBe(
      `finished on ${day}, continued after`,
    );
  });

  it("is nothing for a session that wasn't finished, or ended when it was first finished", () => {
    expect(continuedAfter({ firstCompleted: null, ended: null })).toBeNull();
    expect(continuedAfter({ firstCompleted: first, ended: ended(first) })).toBeNull();
  });
});
