import type { CoderResponse, LinkResponse, QuestionAgreement, QuestionAnswers } from "@annotinder/contracts";

// What the guide's pictures of the Coders, Links and Results pages show
// (`SamplePages.tsx`): the sample study's coders with their units and links,
// and results as they could look once coders are further (made up: more
// answers than the sample's three units give).

const now = new Date("2026-01-01T12:00:00Z");

/** The sample coders' ids (random, as every coder's), by name. */
export const SAMPLE_CODER_IDS = { anna: "a7k2m9xt", bob: "b3n8q4wz", carla: "c5r6t2hy" } as const;

const coder = (
  name: keyof typeof SAMPLE_CODER_IDS,
  pseudonym: string,
  units: Partial<CoderResponse>,
): CoderResponse => ({
  coder: SAMPLE_CODER_IDS[name],
  kind: "expert",
  pseudonym,
  name: name[0]!.toUpperCase() + name.slice(1),
  email: `${name}@uni.example`,
  emailVerifiedAt: now,
  participantId: null,
  created: now,
  sets: [name],
  assigned: 0,
  assignedDraft: 0,
  draftDiffers: false,
  done: 0,
  remaining: 0,
  sessions: 1,
  lastActive: now,
  ...units,
});

/** Anna is done, Bob has a unit left, and Carla is in the draft coder set only. */
export const SAMPLE_CODERS: CoderResponse[] = [
  coder("anna", "fast blue heron", { assigned: 2, assignedDraft: 2, done: 2 }),
  coder("bob", "old red fox", { assigned: 2, assignedDraft: 2, done: 1, remaining: 1 }),
  coder("carla", "spotted grey owl", {
    emailVerifiedAt: null,
    assignedDraft: 1,
    draftDiffers: true,
    sessions: 0,
    lastActive: null,
  }),
];

/** The study's link. */
export const SAMPLE_LINKS: LinkResponse[] = [
  {
    id: 1,
    studyId: -1,
    label: "Open link",
    secret: "sample-link",
    uses: 2,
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
    answered: 40,
    skipped: 0,
    counts: [
      { value: "politics", count: 18 },
      { value: "economy", count: 13 },
      { value: "health", count: 9 },
    ],
  },
];

const agreement = (question: string, metric: "nominal" | "ordinal", alpha: number, percent: number) => ({
  question,
  item: null,
  option: null,
  loop: "loop_1",
  type: metric,
  metric,
  alpha,
  percent,
  units: 20,
  coders: [],
  pairs: [],
});

export const SAMPLE_AGREEMENT: QuestionAgreement[] = [
  agreement("topic", "nominal", 0.86, 0.9),
  agreement("tone", "ordinal", 0.71, 0.8),
];
