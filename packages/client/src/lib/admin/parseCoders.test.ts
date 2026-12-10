import { describe, expect, it } from "vitest";
import { codersToCreate, parseCoderEmails, parseCoders } from "./parseCoders";

const read = (text: string, existing: { email?: string | null }[] = []) => parseCoders(text, existing);

describe("the Add coders text", () => {
  it("reads an address per line, with a name or without, in either order", () => {
    expect(read("anna@uni.nl, Anna Jansen\nBob; bob@uni.nl\n\ncarla@uni.nl")).toEqual([
      { line: 1, email: "anna@uni.nl", name: "Anna Jansen", error: null },
      { line: 2, email: "bob@uni.nl", name: "Bob", error: null },
      { line: 4, email: "carla@uni.nl", name: null, error: null },
    ]);
  });

  it("skips a header line", () => {
    expect(read("email,name\nanna@uni.nl,Anna").map((p) => p.email)).toEqual(["anna@uni.nl"]);
  });

  it("refuses a line without an address, with too many values or a name that can't be one", () => {
    const [noAddress, many, badName] = read("anna@uni.nl\nAnna\na@uni.nl,b,c\nb@uni.nl,a#b").slice(1);
    expect(noAddress!.error).toMatch(/Not an email address/);
    expect(many!.error).toMatch(/Too many values/);
    expect(badName!.error).toMatch(/; or #/);
  });

  it("refuses an address given twice or taken, ignoring case; names may repeat", () => {
    const parsed = read("anna@uni.nl, Anna\nANNA@uni.nl\nbob@uni.nl, Anna\ncarl@uni.nl", [{ email: "Carl@uni.nl" }]);
    expect(parsed.map((p) => p.error)).toEqual([
      null,
      "Another coder has this email address",
      null,
      "Another coder has this email address",
    ]);
  });
});

describe("addresses from a file", () => {
  it("are checked as lines are", () => {
    expect(parseCoderEmails(["anna@uni.nl", "anna"], []).map((p) => p.error)).toEqual([
      null,
      "Not an email address: anna",
    ]);
  });
});

describe("the request", () => {
  it("has the coders when every line is fine, else none", () => {
    expect(codersToCreate(read("anna@uni.nl, Anna\nbob@uni.nl"))).toEqual({
      coders: [{ email: "anna@uni.nl", name: "Anna" }, { email: "bob@uni.nl" }],
    });
    expect(codersToCreate(read("anna@uni.nl\nbob"))).toBeNull();
    expect(codersToCreate(read(""))).toBeNull();
  });
});
