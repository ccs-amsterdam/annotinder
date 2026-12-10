import {
  DEFAULT_CODER_SIGNUP,
  DESIGN_FORMAT_VERSION,
  type CoderKind,
  type DesignVersion,
  type Distribution,
  type SetGroupResponse,
  type StudyResponse,
  type TopLevelItem,
  type UnitField,
  type UnitResponse,
} from "@annotinder/contracts";
import { SAMPLE_SETS, SAMPLE_HEADLINES } from "./sampleData";

// The guide's sample study (docs/client.md §7, "Guide"): a small news
// headlines study as it grows, step by step. Each state is the study after
// a step of the tutorial; the guide draws the real pages from it, read only
// (`sampleClient.ts`).

export const SAMPLE_STUDY_ID = -1;
export const SAMPLE_DESIGN_ID = -1;
const now = new Date("2026-01-01T12:00:00Z");

/** The tutorial's states, in order: each is the one before with one more step done. */
export const SAMPLE_STATES = [
  "start",
  "units",
  "age",
  "loop",
  "topic",
  "expert",
  "sets",
  "deployed",
  "coded",
  "screening",
] as const;
export type SampleStateName = (typeof SAMPLE_STATES)[number];

export interface SampleState {
  study: StudyResponse;
  fields: UnitField[];
  units: UnitResponse[];
  /** The design; null: none saved yet. */
  items: TopLevelItem[] | null;
  distribution: Distribution;
  /** Coders by name (ids in `SAMPLE_CODER_IDS`); empty: none yet. */
  coders: string[];
  groups: SetGroupResponse[];
  deployed: boolean;
  /** Units each coder coded, by name. */
  coded: Record<string, number>;
}

const AGE = {
  type: "question",
  name: "age",
  variable: { type: "numeric", question: "How old are you?" },
};

const TOPIC = {
  type: "question",
  name: "topic",
  variable: {
    type: "nominal",
    question: "What is this headline about?",
    options: [
      { value: "politics", label: "Politics" },
      { value: "economy", label: "Economy" },
      { value: "health", label: "Health" },
      { value: "other", label: "Other" },
    ],
  },
};

const loop = (...questions: object[]) => ({
  type: "unit_loop",
  id: "loop_1",
  label: "Headlines",
  units: {},
  // Fixed keys, so a step can select them
  _key: "loop",
  children: [
    { type: "layout", _key: "layout", label: "Headline", template: "# $unit.headline\n\n$unit.body" },
    ...questions,
  ],
});

/** Too young: the session ends right after the age question. */
const SCREENING = {
  type: "branch",
  _key: "screening",
  label: "Too young",
  condition: { script: "$var.age.value < 18" },
  children: [
    {
      type: "end",
      name: "too_young",
      outcome: "screenout",
      message: "Thank you! This study is for adults only.",
    },
  ],
};

const START: SampleState = {
  study: {
    id: SAMPLE_STUDY_ID,
    publicId: "samplestudy1",
    name: "News headlines",
    archived: false,
    coderKind: null,
    crowd: {},
    created: now,
    reopenMinutes: null,
    redirectUrls: {},
    coderSignup: DEFAULT_CODER_SIGNUP,
  },
  fields: [],
  units: [],
  items: null,
  distribution: { mode: "all" },
  coders: [],
  groups: [],
  deployed: false,
  coded: {},
};

const withKind = (state: SampleState, coderKind: CoderKind): SampleState => ({
  ...state,
  study: { ...state.study, coderKind },
});

/** What each step changes. */
const STEPS: Record<Exclude<SampleStateName, "start">, (s: SampleState) => SampleState> = {
  units: (s) => ({
    ...s,
    fields: [
      { name: "headline", type: "text" },
      { name: "body", type: "text" },
    ],
    units: SAMPLE_HEADLINES.map(([headline, body], i) => ({
      id: i + 1,
      externalId: `h${i + 1}`,
      coded: false,
      data: { headline, body },
    })),
  }),
  age: (s) => ({ ...s, items: [AGE] as unknown as TopLevelItem[] }),
  loop: (s) => ({ ...s, items: [AGE, loop()] as unknown as TopLevelItem[] }),
  topic: (s) => ({ ...s, items: [AGE, loop(TOPIC)] as unknown as TopLevelItem[] }),
  expert: (s) => ({ ...withKind(s, "expert"), distribution: { mode: "own" } }),
  sets: (s) => ({ ...s, coders: ["anna", "bob", "carla"], groups: SAMPLE_SETS }),
  deployed: (s) => ({ ...s, deployed: true, study: { ...s.study, reopenMinutes: null } }),
  coded: (s) => ({
    ...s,
    units: s.units.map((u) => ({ ...u, coded: true })),
    coded: { anna: 6, bob: 4, carla: 2 },
  }),
  screening: (s) => ({ ...s, items: [AGE, SCREENING, loop(TOPIC)] as unknown as TopLevelItem[] }),
};

/** The study after each step. */
export const SAMPLE: Record<SampleStateName, SampleState> = (() => {
  const states = { start: START } as Record<SampleStateName, SampleState>;
  for (let i = 1; i < SAMPLE_STATES.length; i++) {
    const name = SAMPLE_STATES[i] as Exclude<SampleStateName, "start">;
    states[name] = STEPS[name](states[SAMPLE_STATES[i - 1]]);
  }
  return states;
})();

/** A state's design version, as the server would send it; null without a design. */
export function sampleDesign(state: SampleState): DesignVersion | null {
  if (!state.items) return null;
  return {
    id: SAMPLE_DESIGN_ID,
    studyId: SAMPLE_STUDY_ID,
    formatVersion: DESIGN_FORMAT_VERSION,
    note: null,
    created: now,
    updated: now,
    updatedBy: null,
    revision: 1,
    immutable: state.deployed,
    valid: true,
    items: state.items,
    units: { fields: state.fields },
    session: {},
    public: { title: "News headlines" },
  };
}
