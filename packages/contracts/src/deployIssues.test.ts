import { describe, expect, it } from "vitest";
import { DeployIssueSchema, MAX_ISSUE_UNITS, deployIssue, deployIssueText, splitIssues } from "./deployIssues.js";

describe("deploy issues", () => {
  it("know their severity, and keep ids apart from their text", () => {
    const missing = deployIssue("coders_without_account", { count: 2 }, { coders: ["k7mz2xqa", "p9fw4hte"] });
    expect(missing).toEqual({
      code: "coders_without_account",
      severity: "warning",
      params: { count: 2 },
      coders: ["k7mz2xqa", "p9fw4hte"],
    });
    expect(deployIssueText(missing)).toBe(
      "2 coders aren't linked to an account yet: they can code once they've used their claim link (Coders, Copy claim link).",
    );
    const noSet = deployIssue("no_coder_set", {});
    expect(noSet.severity).toBe("error");
    const answers = deployIssue(
      "answer_keys_missing",
      { loop: "main", type: "check", column: "answer_topic", question: "topic", count: 1 },
      { units: [12] },
    );
    expect(answers.severity).toBe("warning");
    expect(deployIssueText(answers)).toBe(
      "Unit block 'main': 1 check unit has no right answer for 'topic' in column answer_topic: they aren't checked.",
    );
    expect(splitIssues([noSet, missing, answers])).toEqual({ errors: [noSet], warnings: [missing, answers] });
  });

  it("hold at most MAX_ISSUE_UNITS unit ids", () => {
    const ids = Array.from({ length: MAX_ISSUE_UNITS + 5 }, (_, i) => i + 1);
    const issue = deployIssue("units_unassigned", { count: ids.length, by: ["coder", "part"] }, { units: ids });
    expect(issue.units).toHaveLength(MAX_ISSUE_UNITS);
    expect(deployIssueText(issue)).toBe(
      `${ids.length} units are in no coder or part set a unit block shows and aren't test units: no coder gets them.`,
    );
  });

  it("parse by their code's params", () => {
    expect(DeployIssueSchema.safeParse(deployIssue("part_not_shown", { part: "a" })).success).toBe(true);
    expect(
      DeployIssueSchema.safeParse({ code: "part_not_shown", severity: "warning", params: { loop: "a" } }).success,
    ).toBe(false);
  });
});
