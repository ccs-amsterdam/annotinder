import { describe, expect, it } from "vitest";
import type { CoderResponse } from "@annotinder/contracts";
import { coderNames } from "./coderNames";

const coder = (c: string, extra: Partial<CoderResponse>): CoderResponse =>
  ({ coder: c, joinedBy: "invited", pseudonym: `pseudonym ${c}`, ...extra }) as CoderResponse;

const names = coderNames([
  coder("k7m2q9xt", { name: "Anna", email: "anna@uni.nl" }),
  coder("b3n8q4wz", { name: "anna@uni.nl" }),
  coder("x3x3x3x3", { joinedBy: "participant_id", name: null, participantId: "P77" }),
  coder("z9z9z9z9", { joinedBy: "public" }),
]);

describe("the study's coders by id", () => {
  it("show by name, email address, participant id or pseudonym; an unknown id as it is", () => {
    expect(names.label("k7m2q9xt")).toBe("Anna");
    expect(names.label("x3x3x3x3")).toBe("P77");
    expect(names.label("z9z9z9z9")).toBe("pseudonym z9z9z9z9");
    expect(names.label("gone2222")).toBe("gone2222");
  });

  it("a CSV value names a coder by email address (ignoring case), else exact id; not by name", () => {
    expect(names.idOf("ANNA@uni.nl")).toBe("k7m2q9xt");
    expect(names.idOf(" anna ")).toBeUndefined();
    expect(names.idOf("b3n8q4wz")).toBe("b3n8q4wz");
    expect(names.idOf("B3N8Q4WZ")).toBeUndefined();
    expect(names.idOf("bob")).toBeUndefined();
  });
});
