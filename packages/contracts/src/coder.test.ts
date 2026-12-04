import { describe, expect, it } from "vitest";
import {
  CoderPatchSchema,
  CodersCreateSchema,
  CodersQuerySchema,
  DeleteCodersSchema,
  coderInviteChecks,
  coderLabel,
  coderNameProblem,
  duplicateCoders,
  listedCoders,
  maskedText,
  nameOfEmail,
  uniqueName,
  unknownCoders,
} from "./coder.js";

describe("an expert coder's name", () => {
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

describe("creating expert coders", () => {
  it("takes names, each with an email address or without", () => {
    const body = { coders: [{ name: "anna", email: "anna@uni.nl" }, { name: "bob" }] };
    expect(CodersCreateSchema.parse(body)).toEqual(body);
  });

  it("refuses a name that can't be one, an address that isn't one, and an empty list", () => {
    expect(CodersCreateSchema.safeParse({ coders: [{ name: "a;b" }] }).success).toBe(false);
    expect(CodersCreateSchema.safeParse({ coders: [{ name: "anna", email: "anna" }] }).success).toBe(false);
    expect(CodersCreateSchema.safeParse({ coders: [] }).success).toBe(false);
  });

  it("finds names given twice, ignoring case, among themselves and against the existing coders", () => {
    expect(duplicateCoders(["anna", "bob", "Anna", "ANNA"])).toEqual(["Anna"]);
    expect(duplicateCoders(["anna", "carl"], ["Bob", "CARL"])).toEqual(["carl"]);
    expect(duplicateCoders(["anna", "bob"], ["carl"])).toEqual([]);
  });
});

describe("changing a coder", () => {
  it("sets a name, an email address (or clears it), or a pseudonym", () => {
    expect(CoderPatchSchema.parse({ email: "anna@uni.nl" })).toEqual({ email: "anna@uni.nl" });
    expect(CoderPatchSchema.parse({ email: null })).toEqual({ email: null });
    expect(CoderPatchSchema.parse({ name: "Anna", pseudonym: "old red fox" })).toEqual({
      name: "Anna",
      pseudonym: "old red fox",
    });
    expect(CoderPatchSchema.safeParse({ email: "anna" }).success).toBe(false);
    expect(CoderPatchSchema.safeParse({ name: "a#b" }).success).toBe(false);
    expect(CoderPatchSchema.safeParse({}).success).toBe(false);
  });
});

describe("listing coders", () => {
  it("takes one kind of coder, a page after a coder id, and whether to give details", () => {
    expect(CodersQuerySchema.parse({ kind: "expert", limit: "10", after: "k7m2q9xt", details: "true" })).toEqual({
      kind: "expert",
      limit: 10,
      after: "k7m2q9xt",
      details: true,
    });
    expect(CodersQuerySchema.parse({ details: "false" })).toEqual({ details: false });
    expect(CodersQuerySchema.safeParse({ kind: "panel" }).success).toBe(false);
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
  it("are unknown unless they are expert coders' ids, as written", () => {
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

  it("make an expert coder's name from an address, with a number where two collide", () => {
    expect(nameOfEmail("kees@uni.nl")).toBe("k***@uni.nl");
    const taken = new Set(["k***@uni.nl"]);
    expect(uniqueName("k***@uni.nl", taken)).toBe("k***@uni.nl 2");
    expect(uniqueName("K***@uni.nl", taken)).toBe("K***@uni.nl 3");
    expect(uniqueName("b***@uni.nl", taken)).toBe("b***@uni.nl");
  });
});

describe("how researchers see a coder", () => {
  it("by name, email address, participant id, else pseudonym", () => {
    const pseudonym = "fast blue heron";
    expect(coderLabel({ pseudonym, name: "Anna", email: "anna@uni.nl" })).toBe("Anna");
    expect(coderLabel({ pseudonym, name: null, email: "anna@uni.nl" })).toBe("anna@uni.nl");
    expect(coderLabel({ pseudonym, participantId: "P1" })).toBe("P1");
    expect(coderLabel({ pseudonym })).toBe(pseudonym);
  });
});

describe("what the invitation asks of the assigned coders", () => {
  const anna = { coder: "a2b3c4d5", known: true, name: "anna", email: "anna@uni.nl" };
  const bob = { coder: "b2c3d4e5", known: true, name: "bob", email: null };
  // Named in coder_set, but no coder of the study: counted, no id
  const carl = { coder: "carl@uni.nl", known: false, name: "carl@uni.nl", email: null };

  it("signing in: every assigned coder needs an email address; those without by their database id", () => {
    const issues = coderInviteChecks({ mode: "coders", link: "login" }, [anna, bob, carl]);
    expect(issues).toEqual([
      { code: "coders_without_email", severity: "error", params: { count: 2 }, coders: ["b2c3d4e5"] },
    ]);
    expect(coderInviteChecks({ mode: "coders", link: "login" }, [anna])).toEqual([]);
  });

  it("picking a name: a warning for names that look like email addresses (not shortened ones)", () => {
    const dave = { coder: "d2e3f4g5", known: true, name: "dave@uni.nl", email: null };
    const issues = coderInviteChecks({ mode: "coders", link: "pick_name" }, [anna, carl, dave]);
    expect(issues).toEqual([
      { code: "coder_names_like_email", severity: "warning", params: { count: 2 }, coders: ["d2e3f4g5"] },
    ]);
    expect(coderInviteChecks({ mode: "coders", link: "pick_name" }, [anna, bob])).toEqual([]);
    const masked = { coder: "e2f3g4h5", known: true, name: "c***@uni.nl", email: null };
    expect(coderInviteChecks({ mode: "coders", link: "pick_name" }, [masked])).toEqual([]);
  });

  it("a link each, or a crowd: nothing", () => {
    expect(coderInviteChecks({ mode: "coders", link: "per_coder" }, [bob, carl])).toEqual([]);
    expect(coderInviteChecks({ mode: "crowd" }, [bob, carl])).toEqual([]);
  });
});
