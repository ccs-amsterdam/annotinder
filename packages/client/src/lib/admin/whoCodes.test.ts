import { describe, expect, it } from "vitest";
import type { CoderResponse } from "@annotinder/contracts";
import { deployDeletesText, unusedExperts, unusedExpertsText, whoCodes } from "./whoCodes";

const coder = (coder: string, kind: CoderResponse["kind"], email: string | null = null): CoderResponse => ({
  coder,
  kind,
  pseudonym: `p ${coder}`,
  name: kind === "expert" ? coder : null,
  email,
  created: new Date(0),
  assigned: null,
  assignedDraft: null,
  draftDiffers: false,
  done: 0,
  remaining: null,
  sessions: 0,
  lastActive: null,
});

describe("whoCodes", () => {
  it("not chosen: no kind and no invitation", () => {
    expect(whoCodes({ coderKind: null, crowd: {} }, false)).toEqual({ kind: null, invite: null, locked: false });
  });

  it("the study's kind and invitation, fixed once deployed", () => {
    expect(whoCodes({ coderKind: "expert", crowd: {} }, false)).toEqual({
      kind: "expert",
      invite: { mode: "coders" },
      locked: false,
    });
    expect(whoCodes({ coderKind: "crowd", crowd: { maxCoders: 5 } }, true)).toEqual({
      kind: "crowd",
      invite: { mode: "crowd", maxCoders: 5 },
      locked: true,
    });
  });
});

describe("expert coders a design doesn't use", () => {
  const coders = [coder("anna", "expert", "anna@example.org"), coder("bob", "expert"), coder("P1", "crowd")];

  it("are all expert coders when a crowd codes or none is chosen, none when expert coders code", () => {
    expect(unusedExperts(coders, "crowd").map((c) => c.coder)).toEqual(["anna", "bob"]);
    expect(unusedExperts(coders, null).map((c) => c.coder)).toEqual(["anna", "bob"]);
    expect(unusedExperts(coders, "expert")).toEqual([]);
    expect(unusedExperts([coder("P1", "crowd")], "crowd")).toEqual([]);
  });

  it("are named with their number, and their email addresses when they have any", () => {
    expect(unusedExpertsText([])).toBeNull();
    expect(unusedExpertsText(unusedExperts(coders, "crowd"))).toBe(
      "2 expert coders (with email addresses) aren't used by this study",
    );
    expect(unusedExpertsText([coder("anna", "expert", "anna@example.org")])).toBe(
      "1 expert coder (with an email address) isn't used by this study",
    );
    expect(unusedExpertsText([coder("bob", "expert"), coder("carl", "expert")])).toBe(
      "2 expert coders aren't used by this study",
    );
  });

  it("are announced before a crowd's first deploy deletes them", () => {
    expect(deployDeletesText([])).toBeNull();
    expect(deployDeletesText([coder("a", "expert"), coder("b", "expert"), coder("c", "expert")])).toBe(
      "3 expert coders aren't used and will be deleted",
    );
    expect(deployDeletesText([coder("a", "expert")])).toBe("1 expert coder isn't used and will be deleted");
  });
});
