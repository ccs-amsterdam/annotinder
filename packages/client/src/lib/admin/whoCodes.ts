import {
  studyInvite,
  type CoderKind,
  type CoderResponse,
  type Invite,
  type StudyResponse,
} from "@annotinder/contracts";

// Who codes in a study (docs/architecture.md §6.1): the study's choice of
// expert coders or a crowd, made on the Coders page and fixed by its first
// deploy.

/** Who codes in a study now: the kind (null: not chosen yet), how they get in, and whether a deploy fixed it. */
export interface WhoCodes {
  kind: CoderKind | null;
  invite: Invite | null;
  locked: boolean;
}

/** Who codes in a study; `deployed`: it has been deployed, which fixes the kind. */
export function whoCodes(study: Pick<StudyResponse, "coderKind" | "crowd">, deployed: boolean): WhoCodes {
  return { kind: study.coderKind, invite: studyInvite(study.coderKind, study.crowd), locked: deployed };
}

/** The expert coders a study doesn't use: all of them, unless expert coders code. */
export function unusedExperts(coders: readonly CoderResponse[], kind: CoderKind | null): CoderResponse[] {
  return kind === "expert" ? [] : coders.filter((c) => c.kind === "expert");
}

const expertCoders = (n: number) => `${n} expert coder${n === 1 ? "" : "s"}`;

/** What to say about expert coders a design doesn't use; null without any. */
export function unusedExpertsText(experts: readonly CoderResponse[]): string | null {
  if (experts.length === 0) return null;
  const one = experts.length === 1;
  const addresses = experts.some((c) => c.email !== null)
    ? ` (with ${one ? "an email address" : "email addresses"})`
    : "";
  return `${expertCoders(experts.length)}${addresses} ${one ? "isn't" : "aren't"} used by this study`;
}

/** What a crowd's first deploy says beforehand about the expert coders it deletes; null without any. */
export function deployDeletesText(experts: readonly CoderResponse[]): string | null {
  if (experts.length === 0) return null;
  return `${expertCoders(experts.length)} ${experts.length === 1 ? "isn't" : "aren't"} used and will be deleted`;
}
