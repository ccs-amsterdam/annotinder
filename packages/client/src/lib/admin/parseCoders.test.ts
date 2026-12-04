import { describe, expect, it } from "vitest";
import { codersToCreate, parseCoderNames, parseCoders } from "./parseCoders";

const read = (text: string, emailsOnly = false, existing: { name: string | null; email: string | null }[] = []) =>
  parseCoders(text, { emailsOnly, existing });
const ok = (line: number, name: string, email: string | null = null) => ({ line, name, email, error: null });

describe("the Add coders text", () => {
  it("is a coder per line: a name, or a name and an email address", () => {
    expect(read("anna\nbob,bob@uni.nl\ncarl; carl@uni.nl\ndora\tdora@uni.nl")).toEqual([
      ok(1, "anna"),
      ok(2, "bob", "bob@uni.nl"),
      ok(3, "carl", "carl@uni.nl"),
      ok(4, "dora", "dora@uni.nl"),
    ]);
  });

  it("skips empty lines and spaces around values; line numbers are the text's", () => {
    expect(read("\n  anna  \n\n bob ,  bob@uni.nl \r\n")).toEqual([ok(2, "anna"), ok(4, "bob", "bob@uni.nl")]);
    expect(read("")).toEqual([]);
    expect(read("  \n\n")).toEqual([]);
  });

  it("a name without an address after the separator has none", () => {
    expect(read("anna,")).toEqual([ok(1, "anna")]);
  });

  it("skips a header line, whatever its case", () => {
    expect(read("name,email\nanna,anna@uni.nl")).toEqual([ok(2, "anna", "anna@uni.nl")]);
    expect(read("Coder\tE-mail\nanna")).toEqual([ok(2, "anna")]);
    expect(read("coder name\nanna")).toEqual([ok(2, "anna")]);
    // Only the first line, and only when it names the columns
    expect(read("anna\ncoder").map((p) => p.name)).toEqual(["anna", "coder"]);
    expect(read("coder,anna@uni.nl").map((p) => p.name)).toEqual(["coder"]);
  });

  it("these are email addresses: each line is an address, and a shortened form of it the name", () => {
    expect(read("anna@uni.nl\nBob@Uni.nl", true)).toEqual([
      ok(1, "a***@uni.nl", "anna@uni.nl"),
      ok(2, "B***@Uni.nl", "Bob@Uni.nl"),
    ]);
    expect(read("email\nanna@uni.nl", true)).toEqual([ok(2, "a***@uni.nl", "anna@uni.nl")]);
    expect(read("anna", true)[0].error).toBe("Not an email address: anna");
    expect(read("anna,anna@uni.nl", true)[0].error).toBe("One email address per line");
  });

  it("names that collide get a number, also against the study's coders", () => {
    const existing = [{ name: "a***@uni.nl", email: "anna@uni.nl" }];
    expect(read("ann@uni.nl\nalex@uni.nl", true, existing).map((p) => p.name)).toEqual([
      "a***@uni.nl 2",
      "a***@uni.nl 3",
    ]);
  });

  it("says per line what is wrong: the name, the address, or too many values", () => {
    const errors = read(`${"x".repeat(65)}\nanna,not-an-address\nbob,bob@uni.nl,extra\nan#na\n,carl@uni.nl`).map(
      (p) => p.error,
    );
    expect(errors).toEqual([
      "A name has at most 64 characters",
      "Not an email address: not-an-address",
      "Too many values: a name, or a name and an email address",
      "A name has no ; or #",
      "A name can't be empty",
    ]);
  });

  it("refuses a name given twice, ignoring case; the first stays", () => {
    expect(read("anna\nbob\nAnna").map((p) => p.error)).toEqual([
      null,
      null,
      "There is a coder with this name already",
    ]);
  });

  it("refuses a name or an address one of the study's coders has", () => {
    const existing = [{ name: "Anna", email: "anna@uni.nl" }];
    expect(read("anna\nbob,ANNA@uni.nl\ncarl,carl@uni.nl", false, existing).map((p) => p.error)).toEqual([
      "There is a coder with this name already",
      "Another coder has this email address",
      null,
    ]);
    expect(read("Anna@uni.nl", true, existing)[0]!.error).toBe("Another coder has this email address");
  });

  it("refuses an address two lines share", () => {
    expect(read("anna,a@uni.nl\nbob,A@uni.nl").map((p) => p.error)).toEqual([
      null,
      "Another coder has this email address",
    ]);
  });
});

describe("what is saved", () => {
  it("is every coder read, by name, with their address where they have one", () => {
    expect(codersToCreate(read("anna\nbob,bob@uni.nl"))).toEqual({
      coders: [{ name: "anna" }, { name: "bob", email: "bob@uni.nl" }],
    });
  });

  it("is nothing while a line has an error, or without any coder", () => {
    expect(codersToCreate(read("anna\nanna"))).toBeNull();
    expect(codersToCreate(read(""))).toBeNull();
  });
});

describe("a file's unknown coders", () => {
  const existing = [{ name: "anna", email: "anna@uni.nl" }];

  it("are taken as they are: a comma or a header-like name is part of the name", () => {
    const parsed = parseCoderNames(["Smith, J.", "name"], { emailsOnly: false, existing });
    expect(parsed.map((p) => [p.name, p.email, p.error])).toEqual([
      ["Smith, J.", null, null],
      ["name", null, null],
    ]);
  });

  it("as email addresses are the address, with a shortened name; a taken address is refused", () => {
    const parsed = parseCoderNames(["bob@uni.nl", "ANNA@uni.nl"], { emailsOnly: true, existing });
    expect(parsed[0]).toMatchObject({ name: "b***@uni.nl", email: "bob@uni.nl", error: null });
    expect(parsed[1]!.error).not.toBeNull();
    expect(codersToCreate(parsed)).toBeNull();
  });
});
