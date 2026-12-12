import { describe, expect, it } from "vitest";
import type { CoderResponse } from "@annotinder/contracts";
import { DEFAULT_CODER_SORT, coderColumns, nextSort, sortCoders, unassignedText, unitsText } from "./codersTable";

const coder = (id: string, extra: Partial<CoderResponse> = {}): CoderResponse => ({
  coder: id,
  joinedBy: "invited",
  distribution: "own",
  blockedAt: null,
  blockMessage: null,
  access: "open",
  pseudonym: `p ${id}`,
  name: id,
  email: null,
  created: new Date("2026-01-01"),
  assigned: 0,
  assignedDraft: 0,
  draftDiffers: false,
  done: 0,
  remaining: 0,
  sessions: 0,
  lastActive: null,
  codingNow: false,
  ...extra,
});
const ids = (coders: CoderResponse[]) => coders.map((c) => c.coder);

const byLink = (id: string, extra: Partial<CoderResponse> = {}) =>
  coder(id, { joinedBy: "public", distribution: "all", assigned: null, ...extra });

describe("the table's columns", () => {
  it("Joined and Access always; Email when a coder signs in; Set (draft) only while a draft differs", () => {
    expect(coderColumns([coder("anna")])).toEqual([
      "coder",
      "email",
      "joined",
      "pseudonym",
      "units",
      "access",
      "lastActive",
    ]);
    expect(coderColumns([coder("anna", { draftDiffers: true })])).toContain("unitsDraft");
    expect(coderColumns([byLink("p1")])).toEqual(["coder", "joined", "pseudonym", "units", "access", "lastActive"]);
    expect(coderColumns([byLink("p1"), coder("anna")])).toContain("email");
  });

  it("Units (how they get units) only when coders differ in it, from each other or from the setting", () => {
    expect(coderColumns([coder("anna"), coder("bob")], "own")).not.toContain("distribution");
    expect(coderColumns([coder("anna"), byLink("p1")], "own")).toContain("distribution");
    expect(coderColumns([coder("anna")], "all")).toContain("distribution");
    expect(coderColumns([coder("anna")])).not.toContain("distribution");
  });

  it("Coded says done / assigned for a coder with a set, what they did for others", () => {
    expect(unitsText(coder("anna", { done: 3, assigned: 10 }))).toBe("3 / 10");
    expect(unitsText(coder("bob", { distribution: "divided", done: 3, assigned: 10 }))).toBe("3");
    expect(unitsText(byLink("p1", { done: 4 }))).toBe("4");
  });
});

describe("the table's order", () => {
  const coders = [
    coder("carl", { assigned: 10, done: 8, email: "c@uni.nl", lastActive: new Date("2026-03-02") }),
    coder("Anna", { assigned: 10, done: 0, email: null, lastActive: null }),
    coder("bob", { assigned: 4, done: 3, email: "B@uni.nl", lastActive: new Date("2026-03-05") }),
  ];

  it("starts with who is least far (the share of their units done); equal coders by their id", () => {
    expect(DEFAULT_CODER_SORT).toEqual({ column: "units", descending: false });
    expect(ids(sortCoders(coders, DEFAULT_CODER_SORT))).toEqual(["Anna", "bob", "carl"]);
  });

  it("is by any column, both ways; texts ignore case", () => {
    expect(ids(sortCoders(coders, { column: "coder", descending: false }))).toEqual(["Anna", "bob", "carl"]);
    expect(ids(sortCoders(coders, { column: "coder", descending: true }))).toEqual(["carl", "bob", "Anna"]);
    expect(ids(sortCoders(coders, { column: "units", descending: true }))).toEqual(["carl", "bob", "Anna"]);
  });

  it("is by how coders joined and how they get units, as the table words them", () => {
    const mixed = [byLink("p1"), coder("anna"), byLink("p2", { joinedBy: "participant_id", distribution: "divided" })];
    expect(ids(sortCoders(mixed, { column: "joined", descending: false }))).toEqual(["anna", "p2", "p1"]);
    expect(ids(sortCoders(mixed, { column: "distribution", descending: false }))).toEqual(["p1", "anna", "p2"]);
  });

  it("puts coders without a value last, whichever way", () => {
    expect(ids(sortCoders(coders, { column: "email", descending: false }))).toEqual(["bob", "carl", "Anna"]);
    expect(ids(sortCoders(coders, { column: "email", descending: true }))).toEqual(["carl", "bob", "Anna"]);
    expect(ids(sortCoders(coders, { column: "lastActive", descending: true }))).toEqual(["bob", "carl", "Anna"]);
    expect(ids(sortCoders(coders, { column: "lastActive", descending: false }))).toEqual(["carl", "bob", "Anna"]);
  });

  it("doesn't change the list it is given", () => {
    sortCoders(coders, { column: "coder", descending: false });
    expect(ids(coders)).toEqual(["carl", "Anna", "bob"]);
  });

  it("a click on the sorted column turns it round; another column starts A to Z, or highest first", () => {
    expect(nextSort(DEFAULT_CODER_SORT, "units")).toEqual({ column: "units", descending: true });
    expect(nextSort(DEFAULT_CODER_SORT, "coder")).toEqual({ column: "coder", descending: false });
    expect(nextSort(DEFAULT_CODER_SORT, "email")).toEqual({ column: "email", descending: false });
    expect(nextSort({ column: "coder", descending: false }, "units")).toEqual({ column: "units", descending: true });
    expect(nextSort({ column: "coder", descending: false }, "lastActive")).toEqual({
      column: "lastActive",
      descending: true,
    });
  });
});

describe("the notice about units without a coder", () => {
  it("says where they are: deployed, in the draft, or both", () => {
    const divide = "Divide them over the coders (A set per coder), then deploy the units.";
    expect(unassignedText({ live: 3, draft: 3 }, true)).toBe(
      `3 units have no coder, deployed and in the draft: nobody codes them. ${divide}`,
    );
    expect(unassignedText({ live: 3, draft: 1 }, true)).toBe(
      `3 units have no coder among the deployed units, and 1 in the draft: nobody codes them. ${divide}`,
    );
    expect(unassignedText({ live: 1, draft: 0 }, true)).toBe(
      "1 unit has no coder among the deployed units: nobody codes them. The draft gives every unit a coder: deploy the units to apply it.",
    );
    expect(unassignedText({ live: 0, draft: 2 }, true)).toBe(`2 units have no coder in the draft. ${divide}`);
    expect(unassignedText({ live: null, draft: 1 }, true)).toBe(`1 unit has no coder in the draft. ${divide}`);
  });

  it("isn't there when every unit has a coder, or when no coder has a set", () => {
    expect(unassignedText({ live: 0, draft: 0 }, true)).toBeNull();
    expect(unassignedText({ live: null, draft: 0 }, true)).toBeNull();
    expect(unassignedText({ live: 5, draft: 5 }, false)).toBeNull();
  });
});
