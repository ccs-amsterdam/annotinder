import type { DeploymentResponse, StudyOverview } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { SAMPLE_AGREEMENT, SAMPLE_ANSWERS, SAMPLE_LINKS, sampleCoder } from "./sampleData";
import { SAMPLE_DESIGN_ID, SAMPLE_STUDY_ID, sampleDesign, type SampleState } from "./sampleStudy";

// The API the guide's pictures read the sample study from (`sampleStudy.ts`):
// answers from a state in memory, never writes. Its pages are drawn inert,
// so nothing should write; a write that slips through is refused.

const now = new Date("2026-01-01T12:00:00Z");

type Answers = Partial<Record<keyof ResearcherApi, (...args: never[]) => unknown>>;

function deploymentOf(state: SampleState): DeploymentResponse | null {
  if (!state.deployed) return null;
  return {
    designVersionId: SAMPLE_DESIGN_ID,
    active: true,
    newUnitsMessage: null,
    studyId: SAMPLE_STUDY_ID,
    version: 1,
    updated: now,
    // The Coders setup as the sample study has it (deployed as it is)
    setup: {
      maxCoders: state.study.maxCoders,
      participantParam: state.study.participantParam,
      selfSignUp: state.study.selfSignUp,
    },
  } as DeploymentResponse;
}

const NO_UNIT_CHANGES = { added: 0, changed: 0, removed: 0, sets: false };

/** The study's units, design and settings. */
function studyAnswers(state: SampleState): Answers {
  const design = sampleDesign(state);
  return {
    getStudy: () => state.study,
    listConnections: () => [],
    listStudies: () => [state.study],
    getStudyHistory: () => ({ changes: [] }),
    getDesignVersion: () => design,
    listDesignVersions: () => (design ? [design] : []),
    getUnitFields: () => state.fields,
    // The sample has no removed units
    listUnits: (removed?: boolean) =>
      removed
        ? []
        : state.units.map((u) => ({
            id: u.id,
            externalId: u.externalId,
            hash: String(u.id),
            coded: u.coded,
            deployed: u.deployed,
          })),
    listUnitPage: (q: { offset?: number; limit?: number; removed?: boolean }) => {
      const units = q?.removed ? [] : state.units;
      return { total: units.length, units: units.slice(q?.offset ?? 0, (q?.offset ?? 0) + (q?.limit ?? units.length)) };
    },
    getUnit: (id: number) => state.units.find((u) => u.id === id) ?? null,
    listSetGroups: () => state.groups,
    getDistribution: () => ({
      draft: state.distribution,
      deployed: state.deployed ? state.distribution : null,
      setUp: true,
    }),
  };
}

/** Its coders and what they coded. */
function coderAnswers(state: SampleState): Answers {
  const coders = state.coders.map((name) => sampleCoder(name, state.coded[name] ?? 0, state.deployed));
  return {
    listCoders: () => ({ coders, unassigned: { live: null, draft: 0 } }),
    listCoderUnits: () => ({ coders: [] }),
    listSessions: () => ({ sessions: [], next: null }),
    listDeletionRequests: () => [],
    listCoderDeletions: () => ({ deletions: [] }),
    listLinks: () => (state.deployed ? SAMPLE_LINKS : []),
  };
}

/** Deploying, and the results. */
function deployAnswers(state: SampleState): Answers {
  const deployment = deploymentOf(state);
  return {
    getDeployment: () => deployment,
    getPendingChanges: () =>
      state.deployed
        ? { units: NO_UNIT_CHANGES, designVersionId: null, distribution: false }
        : {
            units: { ...NO_UNIT_CHANGES, added: state.units.length },
            designVersionId: SAMPLE_DESIGN_ID,
            distribution: true,
          },
    checkDeployment: () => ({
      designVersionId: SAMPLE_DESIGN_ID,
      errors: [],
      warnings: [],
      firstDeploy: !state.deployed,
      changes: {
        design: true,
        units: { ...NO_UNIT_CHANGES, added: state.units.length },
        distribution: true,
      },
      reopenMinutes: state.study.reopenMinutes,
      newUnitsMessage: null,
      token: null,
    }),
    listDeploymentVersions: () =>
      deployment
        ? [
            {
              version: 1,
              designVersionId: SAMPLE_DESIGN_ID,
              changes: {
                design: true,
                units: { ...NO_UNIT_CHANGES, added: state.units.length },
                distribution: true,
              },
              client: { release: "", commit: "" },
              deployedBy: "you@uni.example",
              deployedVia: null,
              keyName: null,
              created: now,
            },
          ]
        : [],
    getResultsAnswers: () => ({ questions: state.coded.anna ? SAMPLE_ANSWERS : [] }),
    getResultsAgreement: () => ({ questions: state.coded.anna ? SAMPLE_AGREEMENT : [] }),
    listResultCoders: () => ({ coders: [] }),
    listResultUnits: () => ({ units: [] }),
    getOverview: () => overview(state),
  };
}

/** The overview's counts (the Download page says how many coders and units). */
function overview(state: SampleState): StudyOverview {
  const coded = Object.values(state.coded);
  const codings = coded.reduce((a, b) => a + b, 0);
  return {
    units: state.units.length,
    groups: [],
    coders: { total: state.coders.length, started: coded.length, activeLastDay: 0 },
    answers: codings,
    codings,
    loops: [],
    lastActivity: state.activity.length ? new Date(`${state.activity.at(-1)!.day}T16:00:00Z`) : null,
    activity: state.activity,
  };
}

/** A ResearcherApi for the sample study in this state. */
export function sampleClient(state: SampleState): ResearcherApi {
  const answers: Answers = { ...studyAnswers(state), ...coderAnswers(state), ...deployAnswers(state) };
  const api: ResearcherApi = new Proxy({} as ResearcherApi, {
    get(_, prop) {
      if (prop === "studyId") return SAMPLE_STUDY_ID;
      if (prop === "forStudy") return () => api;
      if (prop === "then") return undefined;
      const answer = answers[prop as keyof ResearcherApi];
      return async (...args: never[]) => {
        if (answer) return answer(...args);
        if (/^(get|list)/.test(String(prop))) return null;
        throw new Error("The sample study can't be changed");
      };
    },
  });
  return api;
}
