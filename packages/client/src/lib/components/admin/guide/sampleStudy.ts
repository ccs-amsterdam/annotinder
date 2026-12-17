import {
  DEFAULT_STUDY_SECURITY,
  DESIGN_FORMAT_VERSION,
  defaultDistribution,
  type DesignVersion,
  type Distribution,
  type StudyKind,
  type SetGroupResponse,
  type StudyResponse,
  type SessionSpec,
  type StudyOverview,
  type TopLevelItem,
  type UnitField,
  type UnitResponse,
} from "@annotinder/contracts";
import { SAMPLE_GROUP_SET, SAMPLE_SETS, SAMPLE_HEADLINES, sampleCoderOf } from "./sampleData";
import * as I from "./sampleItems";

// The guide's sample study (docs/client.md §7, "Guide"): a small news
// headlines study as it grows, step by step. Each state is the study after
// a step of a tutorial: a state before it with one change. The first
// study's coders are a team; the tutorials branch: the crowd's study and
// the features start from its design, the layouts from its units. The guide draws the real pages from a
// state, read only (`sampleClient.ts`).

export const SAMPLE_STUDY_ID = -1;
export const SAMPLE_DESIGN_ID = -1;
const now = new Date("2026-01-01T12:00:00Z");

export interface SampleState {
  study: StudyResponse;
  fields: UnitField[];
  units: UnitResponse[];
  /** The design; null: none saved yet. */
  items: TopLevelItem[] | null;
  /** The design's session: URL parameters, the end. */
  session: SessionSpec;
  distribution: Distribution;
  /** Coders by name (ids in `SAMPLE_CODER_IDS`); empty: none yet. */
  coders: string[];
  groups: SetGroupResponse[];
  deployed: boolean;
  /** Units each coder coded, by name. */
  coded: Record<string, number>;
  /** Answers per day (the overview's graph). */
  activity: StudyOverview["activity"];
}

const START: SampleState = {
  study: {
    id: SAMPLE_STUDY_ID,
    publicId: "samplestudy1",
    name: "News headlines",
    archived: false,
    kind: "team",
    maxCoders: null,
    selfSignUp: null,
    participantParam: null,
    contactUserId: null,
    showContact: true,
    groupBalance: "each",
    created: now,
    reopenMinutes: null,
    finishMinutes: null,
    finishBy: null,
    redirectUrls: {},
    security: DEFAULT_STUDY_SECURITY,
  },
  fields: [],
  units: [],
  items: null,
  session: {},
  distribution: defaultDistribution("team"),
  coders: [],
  groups: [],
  deployed: false,
  coded: {},
  activity: [],
};

/** The study as one of this kind would be, with its kind's first way of getting units (a picture: a study's kind never changes). */
const withKind = (state: SampleState, kind: StudyKind): SampleState => ({
  ...state,
  study: { ...state.study, kind },
  distribution: defaultDistribution(kind),
});
const deployed = (state: SampleState): SampleState => ({
  ...state,
  deployed: true,
  units: state.units.map((u) => ({ ...u, deployed: true })),
});
const withItems = (state: SampleState, ...items: object[]): SampleState => ({
  ...state,
  items: items as unknown as TopLevelItem[],
});
const SOURCES = ["Daily Herald", "The Courier", "Morning Post"];

/** Forty coders who joined by the link, over ten days, a few units each. */
function crowdCoding(state: SampleState): SampleState {
  const coded = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`crowd${i + 1}`, 3 + (i % 4)]));
  const activity = Array.from({ length: 30 }, (_, i) => {
    const day = new Date(now.getTime() - (29 - i) * 86_400_000).toISOString().slice(0, 10);
    const coders = i < 20 ? 0 : [2, 5, 6, 4, 7, 3, 5, 4, 2, 2][i - 20];
    return { day, coders, answers: coders * 9 };
  });
  return { ...state, coded, activity, units: state.units.map((u) => ({ ...u, coded: true })) };
}

type Step = [from: string, change: (s: SampleState) => SampleState];

/** Each state: the state it starts from, and what changes. In order: a state comes after the one it starts from. */
const STEPS = {
  // A simple study with a team of coders, who sign in, each with a set of units
  units: [
    "start",
    (s) => ({
      ...s,
      fields: [
        { name: "headline", type: "text" },
        { name: "body", type: "text" },
      ],
      units: SAMPLE_HEADLINES.map(([headline, body], i) => ({
        id: i + 1,
        externalId: `h${i + 1}`,
        coded: false,
        deployed: false,
        data: { headline, body },
      })),
    }),
  ],
  loop: ["units", (s) => withItems(s, I.loop())],
  topic: ["loop", (s) => withItems(s, I.loop(I.TOPIC))],
  sets: ["topic", (s) => ({ ...s, coders: ["anna", "bob", "carla"], groups: SAMPLE_SETS })],
  // Or: who codes which unit, in a column of the units
  "coder-column": [
    "sets",
    (s) => ({
      ...s,
      fields: [...s.fields, { name: "coder", type: "text" }],
      units: s.units.map((u) => ({ ...u, data: { ...u.data, coder: sampleCoderOf(u.id) } })),
    }),
  ],
  deployed: ["sets", deployed],
  coded: [
    "deployed",
    (s) => ({ ...s, units: s.units.map((u) => ({ ...u, coded: true })), coded: { anna: 6, bob: 4, carla: 2 } }),
  ],
  // A simple study with a crowd, who come by the link
  "crowd-age": ["topic", (s) => withItems(s, I.block(I.AGE), I.loop(I.TOPIC))],
  crowd: ["crowd-age", (s) => withKind(s, "crowd")],
  "crowd-groups": ["crowd", (s) => ({ ...s, groups: [SAMPLE_GROUP_SET] })],
  "crowd-queue": [
    "crowd",
    (s) => ({
      ...s,
      distribution: {
        mode: "divided",
        divide: { batchSize: 4, codersPerUnit: { min: 3, max: 5 } },
      },
    }),
  ],
  "crowd-deployed": ["crowd-queue", (s) => deployed({ ...s, study: { ...s.study, reopenMinutes: 180 } })],
  "crowd-coded": ["crowd-deployed", crowdCoding],
  // Useful features
  conditional: ["crowd", (s) => withItems(s, I.block(I.AGE, I.RETIRED), I.loop(I.TOPIC))],
  screening: [
    "crowd",
    (s) => ({ ...withItems(s, I.block(I.AGE, I.SCREENING), I.loop(I.TOPIC)), session: { urlParams: [I.PID_PARAM] } }),
  ],
  experiment: ["crowd", (s) => withItems(s, I.block(I.VERSION), I.loop(I.TOPIC))],
  "condition-layout": ["crowd", (s) => withItems(s, I.block(I.VERSION), I.loop(I.VERSION_LAYOUTS, I.TOPIC))],
  comments: ["topic", (s) => withItems(s, I.loop(I.TOPIC_WITH_COMMENTS))],
  // Advanced layouts
  fields: [
    "topic",
    (s) => ({
      ...withItems(s, I.loop(I.FIELDS_LAYOUT, I.TOPIC)),
      fields: [...s.fields, { name: "source", type: "text" }, { name: "date", type: "text" }],
      units: s.units.map((u, i) => ({
        ...u,
        data: { ...u.data, source: SOURCES[i % SOURCES.length], date: `${(i % 28) + 1} March 2026` },
      })),
    }),
  ],
  highlights: ["fields", (s) => withItems(s, I.loop(I.HIGHLIGHT_LAYOUT, I.TOPIC))],
  "two-layouts": ["fields", (s) => withItems(s, I.loop(I.FIELDS_LAYOUT, I.TOPIC, I.BODY_LAYOUT, I.TONE))],
  spans: ["topic", (s) => withItems(s, I.loop(I.SPAN_LAYOUT, I.ACTORS))],
  "options-from-spans": ["spans", (s) => withItems(s, I.loop(I.SPAN_LAYOUT, I.ACTORS, I.MAIN_ACTOR))],
} satisfies Record<string, Step>;

export type SampleStateName = "start" | keyof typeof STEPS;
export const SAMPLE_STATES = ["start", ...Object.keys(STEPS)] as SampleStateName[];

/** The study after each step. */
export const SAMPLE: Record<SampleStateName, SampleState> = (() => {
  const states = { start: START } as Record<SampleStateName, SampleState>;
  for (const [name, [from, change]] of Object.entries(STEPS) as [SampleStateName, Step][])
    states[name] = change(states[from as SampleStateName]);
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
    session: state.session,
    public: { title: "News headlines" },
  };
}
