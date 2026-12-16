import { describe, expect, it } from "vitest";
import {
  CoderPatchSchema,
  CodersCreateSchema,
  CodersQuerySchema,
  CodersUpdateSchema,
  DeleteCodersSchema,
  MAX_UNITS_PER_CODER,
  coderSetChecks,
  coderLabel,
  coderNameProblem,
  duplicateCoders,
  listedCoders,
  maskedText,
  nameOfLogin,
  unknownCoders,
} from "./coder.js";

describe("a coder's name", () => {
  it("is a name, a number or an email address of 1 to 64 characters", () => {
    for (const name of ["anna", "Anna de Vries", "17", "anna@uni.nl", "x".repeat(64)])
      expect(coderNameProblem(name)).toBeNull();
  });

  it("isn't empty, longer than 64 characters, or padded with spaces", () => {
    expect(coderNameProblem("")).toMatch(/empty/);
    expect(coderNameProblem("x".repeat(65))).toMatch(/at most 64/);
    expect(coderNameProblem(" anna")).toMatch(/spaces at its ends/);
    expect(coderNameProblem("anna ")).toMatch(/spaces at its ends/);
  });

  it("has no control characters, and no ; or # (a coder_set cell's separators)", () => {
    expect(coderNameProblem("an\tna")).toMatch(/control characters/);
    expect(coderNameProblem("an\u0000na")).toMatch(/control characters/);
    expect(coderNameProblem("anna;bob")).toMatch(/; or #/);
    expect(coderNameProblem("anna#1")).toMatch(/; or #/);
  });
});

describe("creating coders who sign in", () => {
  it("takes email addresses, each with a name or without", () => {
    const body = { coders: [{ name: "anna", email: "anna@uni.nl" }, { email: "bob@uni.nl" }] };
    expect(CodersCreateSchema.parse(body)).toEqual(body);
  });

  it("refuses a coder without an address, a name that can't be one, an address that isn't one, and an empty list", () => {
    expect(CodersCreateSchema.safeParse({ coders: [{ name: "anna" }] }).success).toBe(false);
    expect(CodersCreateSchema.safeParse({ coders: [{ name: "a;b", email: "a@uni.nl" }] }).success).toBe(false);
    expect(CodersCreateSchema.safeParse({ coders: [{ name: "anna", email: "anna" }] }).success).toBe(false);
    expect(CodersCreateSchema.safeParse({ coders: [] }).success).toBe(false);
  });

  it("finds values given twice, ignoring case, among themselves and against the existing coders", () => {
    expect(duplicateCoders(["anna", "bob", "Anna", "ANNA"])).toEqual(["Anna"]);
    expect(duplicateCoders(["anna", "carl"], ["Bob", "CARL"])).toEqual(["carl"]);
    expect(duplicateCoders(["anna", "bob"], ["carl"])).toEqual([]);
  });
});

describe("changing a coder", () => {
  it("sets a name, an email address (or clears it), or a pseudo-ID", () => {
    expect(CoderPatchSchema.parse({ email: "anna@uni.nl" })).toEqual({ email: "anna@uni.nl" });
    expect(CoderPatchSchema.parse({ name: null })).toEqual({ name: null });
    expect(CoderPatchSchema.safeParse({ email: null }).success).toBe(false);
    expect(CoderPatchSchema.parse({ name: "Anna", pseudoId: "old red fox" })).toEqual({
      name: "Anna",
      pseudoId: "old red fox",
    });
    expect(CoderPatchSchema.safeParse({ email: "anna" }).success).toBe(false);
    expect(CoderPatchSchema.safeParse({ name: "a#b" }).success).toBe(false);
    expect(CoderPatchSchema.safeParse({}).success).toBe(false);
  });
});

describe("listing coders", () => {
  it("takes a page after a coder id, and whether to give details", () => {
    expect(CodersQuerySchema.parse({ limit: "10", after: "k7m2q9xt", details: "true" })).toEqual({
      limit: 10,
      after: "k7m2q9xt",
      details: true,
    });
    expect(CodersQuerySchema.parse({ details: "false" })).toEqual({ details: false });
    expect(CodersQuerySchema.safeParse({ details: "panel" }).success).toBe(false);
  });
});

describe("deleting coders", () => {
  it("by session or coder id, saying what the log keeps of participant ids", () => {
    expect(DeleteCodersSchema.parse({ coders: ["k7m2q9xt"], participantIds: "hash" })).toEqual({
      coders: ["k7m2q9xt"],
      participantIds: "hash",
    });
    expect(DeleteCodersSchema.safeParse({ coders: [], sessionIds: [] }).success).toBe(false);
    expect(DeleteCodersSchema.safeParse({ coders: ["x"], participantIds: "drop" }).success).toBe(false);
  });
});

describe("the coders a coder set names", () => {
  it("are unknown unless they are ids of coders who sign in, as written", () => {
    expect(unknownCoders(["anna", "bob", "bob", "Carl"], ["anna", "carl"])).toEqual(["bob", "Carl"]);
    expect(unknownCoders(["anna"], ["anna"])).toEqual([]);
  });

  it("are listed up to ten, then counted", () => {
    expect(listedCoders(["a", "b"])).toBe("a, b");
    const many = Array.from({ length: 13 }, (_, i) => `c${i}`);
    expect(listedCoders(many)).toBe("c0, c1, c2, c3, c4, c5, c6, c7, c8, c9 and 3 more");
  });
});

describe("shortened names and addresses", () => {
  it("keep the first and last characters, and an address's domain if asked", () => {
    expect(maskedText("kees@uni.nl", { first: 1, last: 1, domain: true })).toBe("k***s@uni.nl");
    expect(maskedText("kees@uni.nl", { first: 2, last: 0, domain: false })).toBe("ke***");
    expect(maskedText("Anna de Vries", { first: 1, last: 1, domain: true })).toBe("A***s");
    expect(maskedText("a@uni.nl", { first: 1, last: 1, domain: true })).toBe("a***@uni.nl");
  });

  it("make the name of a coder who signs in from the login's, or none", () => {
    expect(nameOfLogin("Anna  de Vries")).toBe("Anna de Vries");
    expect(nameOfLogin("Anna;#Bob\t")).toBe("Anna Bob");
    expect(nameOfLogin("x".repeat(80))).toHaveLength(64);
    expect(nameOfLogin(" ; ")).toBeNull();
    expect(nameOfLogin(null)).toBeNull();
  });
});

describe("how researchers see a coder", () => {
  it("by name, email address, participant id, else pseudo-ID", () => {
    const pseudoId = "fast blue heron";
    expect(coderLabel({ pseudoId, name: "Anna", email: "anna@uni.nl" })).toBe("Anna");
    expect(coderLabel({ pseudoId, name: null, email: "anna@uni.nl" })).toBe("anna@uni.nl");
    expect(coderLabel({ pseudoId, participantId: "P1" })).toBe("P1");
    expect(coderLabel({ pseudoId })).toBe(pseudoId);
  });
});

describe("what the invitation asks of the assigned coders", () => {
  const anna = { coder: "a2b3c4d5", known: true, name: "anna", email: "anna@uni.nl" };
  const bob = { coder: "b2c3d4e5", known: true, name: "bob", email: null };
  // Named in coder_set, but no coder of the study: counted, no id
  const carl = { coder: "carl@uni.nl", known: false, name: "carl@uni.nl", email: null };

  it("coders with a set sign in: every assigned coder needs an email address; those without by their database id", () => {
    const issues = coderSetChecks([anna, bob, carl]);
    expect(issues).toEqual([
      { code: "coders_without_email", severity: "error", params: { count: 2 }, coders: ["b2c3d4e5"] },
    ]);
    expect(coderSetChecks([anna])).toEqual([]);
  });
});

describe("a change of coders", () => {
  it("takes their most units up to MAX_UNITS_PER_CODER (the column is a 32-bit integer)", () => {
    const update = (maxUnits: number) => CodersUpdateSchema.safeParse({ coders: ["a2b3c4d5"], maxUnits }).success;
    expect(update(MAX_UNITS_PER_CODER)).toBe(true);
    expect(update(MAX_UNITS_PER_CODER + 1)).toBe(false);
    expect(update(2 ** 31)).toBe(false);
  });
});
