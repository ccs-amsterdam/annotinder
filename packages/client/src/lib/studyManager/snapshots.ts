import type { StudyManagerSnapshot } from "./types";

/** No step on screen: nothing of a question or a unit. */
export const NO_STEP = {
  currentItem: null,
  currentUnit: null,
  currentUnitLayout: null,
  currentLoopVariables: null,
  currentUnitTemplate: null,
  currentTexts: null,
  currentUnitVariables: null,
} satisfies Partial<StudyManagerSnapshot>;

/** What StudyManager publishes before the session is loaded. */
export const INITIAL_SNAPSHOT: StudyManagerSnapshot = {
  ...NO_STEP,
  phase: "loading",
  userVariableValues: {},
  error: null,
  errorCode: null,
  errorStudyId: null,
  errorEmail: null,
  refusedUnit: null,
  ending: null,
  quit: false,
  closed: null,
  deletionKey: null,
  deletionRequested: false,
  currentFrozen: false,
  login: null,
  signIn: "none",
  joinedBy: null,
  participantId: null,
  reopen: null,
  newUnits: null,
  welcomeBack: null,
  unsaved: 0,
  unsavedUnits: 0,
  retrying: false,
  practiceWrong: null,
  practiceRight: 0,
  title: null,
  display: {},
  unanswered: { count: 0, places: [] },
  showingUnanswered: false,
  navigation: {
    canGoBack: false,
    canGoForward: false,
    phases: [],
    currentPhaseIndex: 0,
    maxReachedTopIndex: 0,
  },
};
