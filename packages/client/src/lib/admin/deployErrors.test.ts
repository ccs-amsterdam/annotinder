import { describe, expect, it } from "vitest";
import { deployIssue } from "@annotinder/contracts";
import { deployErrorLines } from "./deployErrors";

describe("the Deploy page's errors", () => {
  it("are sentences, each with the page that fixes it; a design's problems one by one", () => {
    const lines = deployErrorLines([
      deployIssue("design_invalid", {
        issues: [{ path: [0], message: "A question has no name" }],
      }),
      deployIssue("no_coder_set", {}),
      deployIssue("coders_without_account", { count: 2 }),
    ]);
    expect(lines).toEqual([
      { text: "The design: A question has no name.", page: "Design" },
      { text: "The coders have no units yet: give each coder a set (I assign them).", page: "Coders" },
      { text: expect.stringContaining("2 coders aren't linked"), page: "Coders" },
    ]);
  });
});
