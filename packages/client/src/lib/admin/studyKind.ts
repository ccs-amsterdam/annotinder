import {
  DEFAULT_DIVIDE,
  distributionDivide,
  signsIn,
  type CoderResponse,
  type Distribution,
  type DistributionMode,
  type DistributionResponse,
  type JoinedBy,
  type ParticipantParam,
  type StudyKind,
} from "@annotinder/contracts";

// Who a study's coders are (contracts studyKind.ts) and how they get units
// (distribution.ts), as the researcher pages word them.

/** How a coder came in, as the Coders table says it. */
export const JOINED_BY_LABELS: Record<JoinedBy, string> = {
  invited: "Added by you",
  signed_up: "Signed up",
  participant_id: "Participant id",
  public: "Public link",
};

/** A team or a crowd, with what each means (the new-study dialog and Settings). */
export const KIND_LABELS: Record<StudyKind, { label: string; text: string }> = {
  team: {
    label: "A team",
    text: "You add coders by email address. They sign in, and find the study on their Code page.",
  },
  crowd: { label: "A crowd", text: "Anyone with the study's link takes part, under a random id." },
};

/** The ways a team's or a crowd's coders get units, as the Coders page offers them. */
export const WAY_LABELS: Record<StudyKind, Partial<Record<DistributionMode, string>>> = {
  team: { own: "I assign them", divided: "Automatically divide units" },
  crowd: { all: "Everyone codes all units", divided: "Automatically divide units" },
};

/**
 * The distribution after choosing this way on the Coders page: `own` and
 * `divided` keep the numbers the draft or the deployed one has (dividing
 * starts with `DEFAULT_DIVIDE` otherwise).
 */
export function distributionWithMode(mode: DistributionMode, data: DistributionResponse): Distribution {
  const kept = [data.draft, data.deployed].find((d) => d?.mode === mode);
  if (mode === "all") return { mode };
  if (mode === "own") return kept?.mode === "own" ? kept : { mode };
  return { mode, divide: (kept && distributionDivide(kept)) ?? DEFAULT_DIVIDE };
}

/** The coders who sign in: the ones a set of units can be for. */
export const signedInCoders = (coders: readonly CoderResponse[]): CoderResponse[] =>
  coders.filter((c) => signsIn(c.joinedBy));

/** Who the coders are in a few words (the design tree's Start row, the Coders page). */
export function kindBrief(kind: StudyKind, participantParam: ParticipantParam | null): string {
  if (kind === "team") return "a team: coders sign in";
  return participantParam ? `a crowd, participant id from ?${participantParam.param}` : "a crowd, by the link";
}
