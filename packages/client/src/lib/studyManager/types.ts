import type {
  StudyContact,
  AnyVariableType,
  CoderUnitResponse,
  DesignItem,
  Display,
  EndItem,
  JoinedBy,
  Reopen,
  SignIn,
  UnitLayout,
  VariableValue,
} from "@annotinder/contracts";
import type { RenderedTemplate } from "../codebook/renderTemplate";

// What StudyManager publishes to the coding screen (docs/client.md §2 "StudyManager").

/**
 * `unanswered`: the coder reached the end with questions or units left open, and is asked whether to finish anyway.
 * `closed`: the study is closed for the coder (`ClosedState`).
 */
export type StudyManagerPhase =
  "loading" | "user_variable" | "unit_variable" | "unanswered" | "finished" | "closed" | "error";

/**
 * Why the study is closed for the coder (docs/coder-identity.md §2, "The
 * study's coders"): the researchers blocked them (`message`: what they are
 * told), it is paused, they were screened out on an earlier visit (the
 * snapshot's `ending`), or their time to finish is over (`timed_out`).
 * `inSession`: the coder has a session here (else nothing started: no
 * User menu). `contact`: whom the coder can write to.
 */
export interface ClosedState {
  access: "blocked" | "paused" | "screened_out" | "timed_out";
  message: string | null;
  inSession: boolean;
  /** The study's contact person (null: not shown). */
  contact: StudyContact | null;
}

/** A question's texts, rendered as templates (docs/client.md §4 "Questions and instructions"). */
export interface QuestionTexts {
  question?: RenderedTemplate;
  /** In a unit loop: how to apply the question, opened from the question (? button or key). */
  instruction?: RenderedTemplate;
  /** The instruction opens by itself now (`instructionOpen`). */
  openInstruction?: boolean;
}

export interface NavigationUnitItem {
  index: number;
  id: number;
  isCurrent: boolean;
}

export interface NavigationUnitQuestion {
  index: number;
  name: string;
  label: string;
  isCurrent: boolean;
  isCompleted: boolean;
}

/** A top-level step of the study, for the navigation menu. */
export interface NavigationPhase {
  index: number;
  name: string;
  type: "unit_loop" | "question" | "end";
  label: string;
  isCurrent: boolean;
  isCompleted: boolean;
  unitCount?: number;
  /** Units this coder will get in the loop, if known (from the server). */
  totalUnits?: number;
  currentUnitIndex?: number;
  units?: NavigationUnitItem[];
  questions?: NavigationUnitQuestion[];
  /** A loop's questions in the codebook (also those a condition may skip). */
  questionCount?: number;
}

export interface StudyManagerNavigation {
  canGoBack: boolean;
  canGoForward: boolean;
  phases: NavigationPhase[];
  currentPhaseIndex: number;
  currentUnitIndex?: number;
  maxReachedTopIndex: number;
}

/** How the session ended at an `end` item: its message and redirect, with their values filled in. */
export interface SessionEnding {
  item: EndItem;
  message: RenderedTemplate | null;
  redirectUrl: string | null;
}

/**
 * A place where the coder left something unanswered: a coder-level
 * question, units in a loop they left (new units, or units a design change
 * opened again), or units they started and left (divided units).
 */
export interface UnansweredPlace {
  /** The top-level step (`NavigationPhase.index`). */
  phaseIndex: number;
  label: string;
  kind: "question" | "units" | "started_units";
  count: number;
}

/** What the coder left unanswered behind them (`findUnanswered`). */
export interface Unanswered {
  count: number;
  places: UnansweredPlace[];
}

/** Where a returning coder left off: the units they finished, of how many (null: it depends on other coders). */
export interface WelcomeBack {
  done: number;
  total: number | null;
}

export interface StudyManagerSnapshot {
  phase: StudyManagerPhase;
  currentItem: DesignItem | null;
  currentUnit: CoderUnitResponse | null;
  currentUnitLayout: UnitLayout | null;
  /** In a unit loop: its questions by name (a relation question shows the spans of others). */
  currentLoopVariables: ReadonlyMap<string, AnyVariableType> | null;
  /** The layout's template with its values evaluated for the current unit. */
  currentUnitTemplate: RenderedTemplate | null;
  /** The current question's texts with their values evaluated. */
  currentTexts: QuestionTexts | null;
  /** The current coder-level question's answer can't change any more: units were coded with it (contracts `loopDependencies`). */
  currentFrozen: boolean;
  userVariableValues: Record<string, VariableValue>;
  currentUnitVariables: Record<string, VariableValue> | null;
  error: string | null;
  /** Machine-readable error code from the server (e.g. `coder_has_session`), if any. */
  errorCode: string | null;
  /** With `researcher_link`: the study, for its preview. */
  errorStudyId: number | null;
  /** With `anonymous_start`: the address the coder is signed in with. */
  errorEmail: string | null;
  /** With `coder_has_session`: the study's contact person (null: not shown). */
  errorContact: StudyContact | null;
  /**
   * With phase `error`: the finished unit whose answers the server refused
   * (400). Besides `retry()`, the coder can go back to it and answer again
   * (`backToRefusedUnit()`).
   */
  refusedUnit: { loop: string; unitId: number } | null;
  /** With phase `finished`: the `end` item that ended the session, if one did. */
  ending: SessionEnding | null;
  /** With phase `finished`: the coder quit (`quit`). */
  quit: boolean;
  /** With phase `closed`: why. */
  closed: ClosedState | null;
  /** The session's deletion key, once the coder stopped for good or asked for it (`quit()`, `loadDeletionKey()`). */
  deletionKey: string | null;
  /** The coder asked for their answers to be deleted (`requestDeletion()`, or on the deletion page). */
  deletionRequested: boolean;
  /** The address the coder signed in with (their session is found by it on any device); null for a coder who joined by a link. */
  login: string | null;
  /** How signing in stands in the session (contracts `SessionResponse.signIn`): required (a coder who signs in) or none. */
  signIn: SignIn;
  /** How the session's coder joined; null in previews. */
  joinedBy: JoinedBy | null;
  /** The participant id of the coder's link (`$session.participant_id`), if it carries one. */
  participantId: string | null;
  /** With phase `finished`: whether the coder can go back (`reopen()`); `until` null: always. */
  reopen: Reopen;
  /** The coder got new units since they were last here: the study's message for it, until dismissed (`dismissNewUnits()`). */
  newUnits: string | null;
  /** When the coder's time to finish ends (contracts `SessionResponse.deadline`); null: no limit. */
  deadline: Date | null;
  /** A new coder is told their deadline when they start, until dismissed (`dismissDeadline()`). */
  deadlineNotice: boolean;
  /** The coder came back to a session with finished units: how many, of how many (null: not known), until dismissed (`dismissWelcomeBack()`). */
  welcomeBack: WelcomeBack | null;
  /** Answers not saved on the server yet (they are sent in the background, `save`). */
  unsaved: number;
  /** The finished units among them. */
  unsavedUnits: number;
  /** Saving failed for lack of a connection (or a server hiccup): it is tried again. */
  retrying: boolean;
  navigation: StudyManagerNavigation;
  /** What the coder left unanswered behind them. */
  unanswered: Unanswered;
  /** "Show unanswered" is on: each answer moves on to the next unanswered question (`showUnanswered()`). */
  showingUnanswered: boolean;
  /**
   * A practice question answered wrongly (docs/architecture.md §6.2): the
   * feedback, shown with the question. With `retry` the coder answers again
   * until right; without, they may go on (`continueAfterPractice`). It is
   * for one question of one unit, and goes when another step is shown.
   */
  practiceWrong: { unitId: number; question: string; messages: RenderedTemplate[]; retry: boolean } | null;
  /** Practice questions answered right so far: the coding screen flashes a check when it goes up. */
  practiceRight: number;
  /** The study's public title (the design's `public.title`), null without one. */
  title: string | null;
  /** How the coding screen looks (the Study entry's `display`): layouts and theme. */
  display: Display;
}

export type StudyManagerListener = () => void;
