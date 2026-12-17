import { describe, expect, it } from "vitest";
import { knownMatches } from "./ConnectionSuggestions";

const person = (userId: number, name: string | null, email: string | null) => ({
  userId,
  name,
  email,
  studies: 1,
  researcher: false,
  tags: [],
});

describe("suggesting people the researcher knows", () => {
  const connections = [person(1, "Anna", "anna@uni.nl"), person(2, null, null), person(3, "Bob", "bob@uni.nl")];

  it("matches name or address, only where the address may be seen", () => {
    expect(knownMatches(connections, "ann", []).map((c) => c.userId)).toEqual([1]);
    expect(knownMatches(connections, "uni.nl", []).map((c) => c.userId)).toEqual([1, 3]);
  });

  it("leaves out addresses already there, and waits for two letters", () => {
    expect(knownMatches(connections, "uni.nl", ["ANNA@uni.nl"]).map((c) => c.userId)).toEqual([3]);
    expect(knownMatches(connections, "a", [])).toEqual([]);
  });
});
