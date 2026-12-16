import { describe, expect, it } from "vitest";
import { assignmentRows } from "./importAssignments";

describe("importing assignments", () => {
  it("reads id, email and an optional order, in any column order", () => {
    expect(assignmentRows("email,id,order\nanna@uni.nl,u1,2\nbob@uni.nl,u2,\n\n")).toEqual({
      rows: [
        { id: "u1", email: "anna@uni.nl", order: 2 },
        { id: "u2", email: "bob@uni.nl" },
      ],
    });
    expect(assignmentRows("ID,Email\nu1,anna@uni.nl")).toEqual({ rows: [{ id: "u1", email: "anna@uni.nl" }] });
  });

  it("says what is wrong", () => {
    expect(assignmentRows("unit,coder\nu1,anna")).toEqual({ error: expect.stringContaining("id and email") });
    expect(assignmentRows("id,email,order\nu1,anna@uni.nl,0")).toEqual({
      error: "Line 2: order is a whole number from 1",
    });
    expect(assignmentRows("id,email\nu1,")).toEqual({ error: "Line 2: an id and an email address" });
    expect(assignmentRows("id,email\n")).toEqual({ error: "The file has no rows." });
  });
});
