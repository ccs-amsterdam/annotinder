import { describe, expect, it } from "vitest";
import { NO_INVITE, deployIssue } from "@annotinder/contracts";
import { deployErrorLines } from "./deployErrors";

describe("the Deploy page's errors", () => {
  it("are sentences, each with the page that fixes it; a design's problems one by one", () => {
    const lines = deployErrorLines([
      deployIssue("design_invalid", {
        issues: [
          { path: [], message: NO_INVITE },
          { path: [0], message: "A question has no name" },
        ],
      }),
      deployIssue("no_coder_set", {}),
      deployIssue("coders_without_email", { count: 2 }),
    ]);
    expect(lines).toEqual([
      { text: "Choose who codes: expert coders or a crowd.", page: "Coders" },
      { text: "The design: A question has no name.", page: "Design" },
      { text: "The coders have no units yet: give each coder a set (A set per coder).", page: "Coders" },
      { text: expect.stringContaining("2 coders have none"), page: "Coders" },
    ]);
  });
});
