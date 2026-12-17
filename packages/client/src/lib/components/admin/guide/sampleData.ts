import type {
  CoderResponse,
  LinkResponse,
  QuestionAgreement,
  QuestionAnswers,
  SetGroupResponse,
} from "@annotinder/contracts";

// The data of the guide's sample study (`sampleStudy.ts`): its units, its
// three coders who sign in with their sets, its link and results (made up).

const now = new Date("2026-01-01T12:00:00Z");

/** The units: a headline and a body each. */
export const SAMPLE_HEADLINES: [string, string][] = [
  ["Parliament votes to lower the voting age to sixteen", "The proposal passed with a narrow majority."],
  ["New malaria vaccine passes final trials", "Researchers expect it to be available next year."],
  ["Bakery prices rise for the third month", "Flour and energy costs keep climbing."],
  ["Minister resigns after budget dispute", "Her party calls for early elections."],
  ["Hospital waiting lists grow again", "Staff shortages are blamed for the delays."],
  ["Central bank keeps interest rates steady", "Inflation is expected to ease this year."],
  ["Local team wins the national cup", "The final ended 2-1 after extra time."],
  ["City council approves new bike lanes", "Construction starts in the spring."],
  ["Unemployment falls to a ten-year low", "Most new jobs are in health care."],
  ["Study links sleep to heart health", "Adults who sleep six hours or less run a higher risk."],
  ["Opposition leader presents climate plan", "The plan aims for net zero by 2040."],
  ["Housing prices cool in the capital", "Fewer buyers took out a mortgage last month."],
];

/** The coders' ids (random, as every coder's), by name. */
export const SAMPLE_CODER_IDS: Record<string, string> = { anna: "a7k2m9xt", bob: "b3n8q4wz", carla: "c5r6t2hy" };

/** Units 1–10 assigned to coders, and two overlap units every coder codes. */
const SETS: Record<string, number[]> = { anna: [1, 2, 3, 4], bob: [5, 6, 7], carla: [8, 9, 10] };
const OVERLAP = [11, 12];

export const SAMPLE_SETS: SetGroupResponse[] = [
  {
    name: "coder_set",
    sets: Object.entries(SETS).map(([name, unitIds]) => ({ name: SAMPLE_CODER_IDS[name]!, unitIds, ordered: false })),
  },
  { name: "test_set", sets: [{ name: "overlap", unitIds: OVERLAP, ordered: false }] },
];

/** Who codes each unit, as a column of the units could say it: a coder's email address (the overlap units: none). */
export function sampleCoderOf(unitId: number): string {
  const name = Object.keys(SETS).find((n) => SETS[n]!.includes(unitId));
  return name ? `${name}@uni.example` : "";
}

/** A crowd's group set: two halves of the units, each coder codes one. */
export const SAMPLE_GROUP_SET: SetGroupResponse = {
  name: "half",
  sets: [
    { name: "a", unitIds: [1, 2, 3, 4, 5, 6], ordered: false },
    { name: "b", unitIds: [7, 8, 9, 10, 11, 12], ordered: false },
  ],
};

/** A coder as the Coders page lists them, with what they coded. */
export function sampleCoder(name: string, done: number, deployed: boolean): CoderResponse {
  const assigned = SETS[name]!.length + OVERLAP.length;
  return {
    coder: SAMPLE_CODER_IDS[name]!,
    joinedBy: "invited",
    blockedAt: null,
    blockMessage: null,
    joinedAt: done > 0 ? now : null,
    leftAt: null,
    access: "open",
    pseudoId: { anna: "fast blue heron", bob: "old red fox", carla: "spotted grey owl" }[name]!,
    name: name[0]!.toUpperCase() + name.slice(1),
    email: `${name}@uni.example`,
    emailVerifiedAt: done > 0 ? now : null,
    participantId: null,
    created: now,
    assigned: deployed ? assigned : 0,
    assignedDraft: assigned,
    draftDiffers: !deployed,
    done,
    remaining: deployed ? assigned - done : 0,
    maxUnits: null,
    sessions: done > 0 ? 1 : 0,
    groups: {},
    lastActive: done > 0 ? now : null,
    lastSession: done > 0 ? now : null,
    urlDetails: {},
    codingNow: false,
  };
}

/** The study's link, once deployed. */
export const SAMPLE_LINKS: LinkResponse[] = [
  {
    id: 1,
    studyId: -1,
    label: "Open link",
    secret: "sample-link",
    uses: 3,
    created: now,
    revokedAt: null,
    retiredAt: null,
  },
];

export const SAMPLE_ANSWERS: QuestionAnswers[] = [
  {
    question: "topic",
    item: null,
    loop: "loop_1",
    type: "nominal",
    answered: 12,
    skipped: 0,
    counts: [
      { value: "politics", count: 4 },
      { value: "economy", count: 4 },
      { value: "health", count: 3 },
      { value: "other", count: 1 },
    ],
  },
];

export const SAMPLE_AGREEMENT: QuestionAgreement[] = [
  {
    question: "topic",
    item: null,
    option: null,
    loop: "loop_1",
    type: "nominal",
    metric: "nominal",
    alpha: 0.82,
    percent: 0.83,
    units: 2,
    coders: [],
    pairs: [],
  },
];
