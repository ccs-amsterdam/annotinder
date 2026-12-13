import {
  CoderChangeSchema,
  joinSignup,
  signsIn,
  type CoderChange,
  type CoderResponse,
  type DistributionMode,
  type Join,
  type JoinedBy,
} from "@annotinder/contracts";
import { ResearcherApiError } from "../api/httpResearcherApi";

// How coders join a study and how each coder gets units (contracts join.ts,
// distribution.ts), as the researcher pages word them.

/** How a coder joined, as the Coders table says it. */
export const JOINED_BY_LABELS: Record<JoinedBy, string> = {
  invited: "Added by you",
  signup: "Signed up",
  participant_id: "Participant id",
  public: "Public link",
};

/** How a coder gets units, as the Coders table says it. */
export const CODER_UNITS_LABELS: Record<DistributionMode, string> = {
  all: "All units",
  own: "Their set",
  divided: "Units that still need coders",
};

/** The two ways of joining, with what each means (the new-study dialog and Settings). */
export const JOIN_WAYS = {
  signIn: {
    label: "Sign in by email",
    text: "You add coders by email address. They find the study on their Code page.",
  },
  link: { label: "By a link, without signing in", text: "Anyone with the link takes part, under a random id." },
};

/** The coders who sign in: the ones a set of units can be for. */
export const signedInCoders = (coders: readonly CoderResponse[]): CoderResponse[] =>
  coders.filter((c) => signsIn(c.joinedBy));

const atMost = (n: number) => `at most ${n} coder${n === 1 ? "" : "s"}`;

/** How coders join in one line; null: not chosen yet. */
export function joinSummary(join: Join | null): string | null {
  if (join === null) return null;
  if (!join.signIn) {
    const parts = ["By a link, without signing in"];
    if (join.participantParam) parts.push(`participant id from ?${join.participantParam.param}`);
    if (join.maxCoders !== undefined) parts.push(atMost(join.maxCoders));
    return parts.join(", ");
  }
  const signup = joinSignup(join);
  if (!signup.open) return "Sign in by email";
  const limits = [
    signup.emailDomain ? `addresses at ${signup.emailDomain}` : null,
    signup.maxCoders !== null ? atMost(signup.maxCoders) : null,
  ].filter((l) => l !== null);
  return `Sign in by email, anyone with the link can sign up${limits.length ? ` (${limits.join(", ")})` : ""}`;
}

/** How coders join in a few words (the design tree's Start row). */
export function joinBrief(join: Join): string {
  if (join.signIn) return joinSignup(join).open ? "coders sign in, or sign up by the link" : "coders sign in";
  return join.participantParam ? `by a link, participant id from ?${join.participantParam.param}` : "by a link";
}

/**
 * The question a refused save asks (409 `existing_coders_choice`): the
 * change is about coders who are in, and the save needs `existingCoders`.
 * null for any other error.
 */
export function existingCodersQuestion(error: unknown): CoderChange | null {
  if (!(error instanceof ResearcherApiError) || error.code !== "existing_coders_choice") return null;
  const body = error.body as { change?: unknown } | undefined;
  const parsed = CoderChangeSchema.safeParse(body?.change);
  return parsed.success ? parsed.data : null;
}
