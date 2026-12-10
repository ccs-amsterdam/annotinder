import { describe, expect, it } from "vitest";
import { recruiterSecretOf } from "./recruiterView";

describe("the recruiter page's secret", () => {
  it("is the URL's fragment, decoded; unreadable is empty", () => {
    expect(recruiterSecretOf("#ab%2Fc")).toBe("ab/c");
    expect(recruiterSecretOf("")).toBe("");
    expect(recruiterSecretOf("#%E0%A4%A")).toBe("");
  });
});
