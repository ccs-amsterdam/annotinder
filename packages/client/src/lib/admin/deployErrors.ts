import { NO_JOIN, deployIssueText, type DeployIssue } from "@annotinder/contracts";

// The Deploy page's errors (docs/client.md §7, "Versions and deploying"):
// each a sentence, with the page where it is fixed.

/** The pages an error is fixed on. */
export type FixPage = "Design" | "Units" | "Coders" | "Settings";

/** An error as the Deploy page shows it. */
export interface DeployErrorLine {
  text: string;
  page: FixPage;
}

const PAGE: Partial<Record<DeployIssue["code"], FixPage>> = {
  undeclared_fields: "Design",
  no_coder_set: "Coders",
  distribution_invalid: "Settings",
  divide_invalid: "Coders",
  coders_without_email: "Coders",
  no_condition_set: "Coders",
  redirect_unset: "Settings",
};

const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

/** The errors as sentences, a design's problems one by one. */
export function deployErrorLines(errors: readonly DeployIssue[]): DeployErrorLine[] {
  return errors.flatMap((issue): DeployErrorLine[] => {
    if (issue.code === "design_invalid")
      return issue.params.issues.map((i) =>
        i.message === NO_JOIN
          ? { text: "Choose how coders join: signed in, or by a link.", page: "Coders" }
          : { text: sentence(`The design: ${i.message}`), page: "Design" },
      );
    if (issue.code === "no_coder_set")
      return [{ text: "The coders have no units yet: give each coder a set (A set per coder).", page: "Coders" }];
    return [{ text: deployIssueText(issue), page: PAGE[issue.code] ?? "Design" }];
  });
}
