import { describe, expect, it } from "vitest";
import type { CoderResponse } from "@annotinder/contracts";
import {
  DEFAULT_CODER_SORT,
  coderColumns,
  codersOfKind,
  nextSort,
  sortCoders,
  unassignedText,
  unitsText,
} from "./codersTable";

const coder = (id: string, extra: Partial<CoderResponse> = {}): CoderResponse => ({
  coder: id,
  kind: "expert",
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
  ...extra,
});
const ids = (coders: CoderResponse[]) => coders.map((c) => c.coder);

describe("which coders the table shows", () => {
  it("those of the study's kind", () => {
    const coders = [coder("anna"), coder("P1", { kind: "crowd" }), coder("bob")];
    expect(ids(codersOfKind(coders, "expert"))).toEqual(["anna", "bob"]);
    expect(ids(codersOfKind(coders, "crowd"))).toEqual(["P1"]);
  });

  it("expert coders: one Units column, and Units (draft) only while a draft differs; a crowd: no address", () => {
    expect(coderColumns("expert", [coder("anna")])).toEqual(["coder", "email", "pseudonym", "units", "lastActive"]);
    expect(coderColumns("expert", [coder("anna", { draftDiffers: true })])).toEqual([
      "coder",
      "email",
      "pseudonym",
      "units",
      "unitsDraft",
      "lastActive",
    ]);
    expect(coderColumns("crowd", [])).toEqual(["coder", "pseudonym", "units", "lastActive"]);
  });

  it("Units says done / assigned for expert coders, what they did for a crowd", () => {
    expect(unitsText(coder("anna", { done: 3, assigned: 10 }))).toBe("3 / 10");
    expect(unitsText(coder("P1", { kind: "crowd", done: 4, assigned: null }))).toBe("4");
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
    expect(unassignedText({ live: 3, draft: 3 }, "expert")).toBe(
      `3 units have no coder, deployed and in the draft: nobody codes them. ${divide}`,
    );
    expect(unassignedText({ live: 3, draft: 1 }, "expert")).toBe(
      `3 units have no coder among the deployed units, and 1 in the draft: nobody codes them. ${divide}`,
    );
    expect(unassignedText({ live: 1, draft: 0 }, "expert")).toBe(
      "1 unit has no coder among the deployed units: nobody codes them. The draft gives every unit a coder: deploy the units to apply it.",
    );
    expect(unassignedText({ live: 0, draft: 2 }, "expert")).toBe(`2 units have no coder in the draft. ${divide}`);
    expect(unassignedText({ live: null, draft: 1 }, "expert")).toBe(`1 unit has no coder in the draft. ${divide}`);
  });

  it("isn't there when every unit has a coder, or for a crowd", () => {
    expect(unassignedText({ live: 0, draft: 0 }, "expert")).toBeNull();
    expect(unassignedText({ live: null, draft: 0 }, "expert")).toBeNull();
    expect(unassignedText({ live: 5, draft: 5 }, "crowd")).toBeNull();
  });
});
