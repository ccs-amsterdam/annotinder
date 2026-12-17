import type { DeviceDetails } from "../shared/devices.js";
import type { SessionRules } from "./sessionValues.js";
import type {
  AnswerTiming,
  DesignVersion,
  DeletionRequest,
  Distribution,
  Divide,
  GroupBalance,
  JoinedBy,
  ParticipantParam,
  SessionEnd,
  StudyContact,
  StudyKind,
  UnitData,
  VariableValue,
} from "@annotinder/contracts";

// What the runtime reads from and writes to the database (store.ts). Not
// part of any API: coders get what the coder API (contracts
// `coderEndpoints`) returns.

/** Everything the runtime needs to run a deployed study, minus unit content. */
export interface DeploymentSpec {
  studyId: number;
  version: number;
  active: boolean;
  design: DesignVersion;
  /** The deployed units (docs/architecture.md §8.4); false: the drafts (a preview). */
  liveUnits: boolean;
  /** Which units coders get (contracts distribution.ts): as deployed; a preview: the draft. */
  distribution: Distribution;
  /** The numbers divided units are handed out with: those of a `divided` distribution (null: another way). */
  divide: Divide | null;
  /** Who the coders are: a team (they sign in) or a crowd (by the link; contracts studyKind.ts). */
  kind: StudyKind;
  /** A crowd's participant id parameter (null: none). */
  participantParam: ParticipantParam | null;
  /** The contact person as coders see them (`studyContact`; null: not shown): shown where they need it. */
  contact: StudyContact | null;
  /** How coders are spread over the groups of several group sets (contracts groups.ts). */
  groupBalance: GroupBalance;
  /** All sets coders get, keyed `group/set` (contracts `setKey`), plus `__all__` (every unit); `ordered`: in position order. */
  sets: { name: string; unitIds: number[]; ordered: boolean }[];
  /**
   * Bumped whenever annotations change outside the runtime (e.g. a
   * researcher resets units), so it reloads what it derived from them.
   */
  annotationEpoch: number;
  /** What returning coders who got new units are told (`{n}`: how many); null: nothing. */
  newUnitsMessage: string | null;
  /** How long coders can go back after finishing, in minutes; null: always (docs/coder-identity.md §9). */
  reopenMinutes: number | null;
  /** The time to finish after a coder starts, in minutes; null: no limit (contracts `finishDeadline`). */
  finishMinutes: number | null;
  /** The date coders finish before; null: no limit. */
  finishBy: Date | null;
  /** Deployment settings: the URL per `redirectSetting` name of end items (docs/architecture.md §5). */
  redirectUrls: Record<string, string>;
}

/** A unit's content, as the runtime reads it. */
export interface Unit {
  id: number;
  externalId: string;
  data: UnitData;
  /** Content hash: different when `data` changes. */
  hash: string;
  /** The unit version (`unit_versions`): what answers about it point to. */
  versionId: number;
}

/**
 * That a coder reached a loop (for the progress counts). Their units in it
 * follow from their session values, except divided units (shares.ts): a
 * part's units are drawn in the first loop the coder reaches that goes
 * through it, and later loops show the ones they finished there.
 */
interface LoopAssignment {
  /** When the coder first asked for the loop's units (ms). */
  at: number;
  /** Divided units: the parts (part groups) whose units are drawn in this loop. */
  drawn?: string[];
  /** Divided units: the units the coder finished in the parts drawn in earlier loops, in that order. */
  units?: number[];
}

/** loop key (the loop's id, contracts `unitLoops`) -> when the coder reached it. */
export type CoderAssignments = Record<string, LoopAssignment>;

/** A coder as the runtime sees it. No email or other identifying data. */
export interface Coder {
  sessionId: number;
  /** How the coder came in (`coders.joined_by`): how they get back in. */
  joinedBy: JoinedBy;
  /** The researchers blocked the coder: they can't continue. */
  blocked: boolean;
  /** What a blocked coder is told, as the researchers wrote it (null: contracts `DEFAULT_BLOCK_MESSAGE`). */
  blockMessage: string | null;
  assignments: CoderAssignments;
  /** Set once the coder reached an `end` item or quit: the session is over. */
  ended: SessionEnd | null;
  /** When the session started: the coder's time to finish counts from it. */
  started: Date;
  /** When the coder first completed the session (it stays when they reopen it); null: not yet. */
  firstCompleted: Date | null;
  /** Set once the coder asked for their answers to be deleted (`Store.requestDeletion`). */
  deletionRequest: DeletionRequest | null;
  /** Stored `$session` values: `coder` (the coder's id), `source`, the URL parameters and linked random conditions. Fixed once set. */
  session: Record<string, string>;
  /** The link the coder joined with. */
  linkId: number | null;
  /** The address the coder signed in with (docs/coder-identity.md §5); null for a coder who joined by the link. */
  email: string | null;
  /** How many units the coder had in the loops they reached when they last loaded the session (null: not yet). */
  knownUnits: number | null;
  /** The coder's own most units per part, where units are divided (`coders.max_units`; null: the study's). */
  maxUnits: number | null;
}

/** The coder for a device's request (docs/coder-identity.md §4). */
export interface ResolveCoderRequest {
  /** This device's key for its session in this deployment (session.ts `coderKey`). */
  coderKey: string;
  /**
   * Other keys the device may have a session under, tried after `coderKey`:
   * where the link carries no participant id (any more), a coder who joined
   * with one is still found on their device.
   */
  otherKeys?: string[];
  /** The device's details, stored when the device joins a session. */
  device?: DeviceDetails;
  /** Required the first time a coder key is seen, to create the coder from a link. */
  linkSecret?: string;
  /** The page's URL parameters: the link's participant id and the design's URL parameters (`sessionValues`). */
  urlParams?: Record<string, string>;
  /** What the deployed design asks of a new session (its Study entry; set by the runtime). */
  sessionRules?: SessionRules;
  /**
   * The coder confirmed starting a new session although their coder
   * already has one (on another device). Without it: 409
   * `coder_has_session`. Also: a device that has a session starts
   * a fresh one (previews' "start over").
   */
  newSession?: boolean;
  /**
   * Reads the device's login, if its address is verified (docs/coder-identity.md
   * §5): it names a coder who signs in, and never ends up on the session of
   * a coder who joined by the link. Asked only when it matters, so coding
   * needs no login lookups: on a device without a session here, to find
   * the coder's session in this study or start it; and to follow the login
   * (`followLogin`).
   */
  login?: () => Promise<CoderLogin | null>;
  /**
   * Whether the device's login is a researcher of the study (a role in it),
   * asked only when a session would start by the link without signing in
   * (docs/coder-identity.md §5). A researcher is asked first (409
   * `researcher_link`), unless `researcherCodes`; their session is marked
   * (`coder_sessions.researcher`). Their login never names the session.
   */
  researcher?: () => Promise<boolean>;
  /** The researcher chose to code anyway (`x-researcher-codes: 1`). */
  researcherCodes?: boolean;
  /**
   * A signed-in person chose to take part anonymously on a link without
   * sign-in (`x-anonymous-start: 1`). Without it: 409 `anonymous_start`.
   */
  anonymousStart?: boolean;
  /**
   * The login decides the session ("Sign in with another account"): a
   * device whose signed-in session has another address moves to the
   * login's session.
   */
  followLogin?: boolean;
  /**
   * Called when the device has no session here, before one is looked for by
   * the link or started (outside the transaction that does): the server's
   * limit on new sessions per address (coder.ts). Throws to refuse.
   */
  beforeNewSession?: () => Promise<void>;
  /** The study is paused: sessions that exist go on, no new ones start (409 `study_paused`). */
  paused?: boolean;
}

/** A coder request's login, with a verified address (docs/coder-identity.md §5): its user, address and name. */
export interface CoderLogin {
  id: number;
  email: string;
  name: string | null;
}

/** A coder, and the device the request came from (`session_devices`; null in previews). */
export interface ResolvedCoder {
  coder: Coder;
  deviceId: number | null;
}

/** The session a continue link is of (docs/coder-identity.md §4). */
export interface ContinuedSession {
  sessionId: number;
  /** How the session's coder joined: a coder who signs in has no continue link. */
  joinedBy: JoinedBy;
  /** The participant id of the session's coder: the new device gets a key for a link that carries it too. */
  participantId: string | null;
}

/** A live coder-level answer (a row without a unit). */
export interface CoderValue {
  value: VariableValue;
  /** Set by the server (a drawn random condition): never changed. */
  assigned: boolean;
  /** A unit loop the coder coded in depends on it: never changed (`loopDependencies`). */
  frozen: boolean;
}

/** Coder-level values to write, a row each (`assigned`: by the server, not answered). */
export interface CoderValuesWrite {
  sessionId: number;
  values: Record<string, VariableValue>;
  assigned?: boolean;
  /** The deployed design the value was given (or assigned) under. */
  designVersionId: number;
  deviceId?: number | null;
  /**
   * How long the coder took per question, as their browser measured it (by
   * variable). A timing for a variable not in `values` (an answer looked at
   * again, not changed) updates that live row's timing only.
   */
  timings?: Record<string, AnswerTiming>;
}

/** A finished coding: a coder answered every question of a loop for a unit (`unit_codings`). */
export interface Coding {
  loop: string;
  unitId: number;
  sessionId: number;
  /** When the coder first finished it (orders their progress), and last changed it. */
  created: Date;
  updated: Date;
  /** The coder's session values (`Coder.session`), when listed with them: whose codings count in a queue. */
  session?: Record<string, string>;
}

/** A divided unit handed out to a coder (`unit_leases`), in a loop, from a queue (`set`): a coder holds up to a batch per queue. */
export interface Lease {
  loop: string;
  set: string;
  sessionId: number;
  unitId: number;
  expires: Date;
}

/**
 * The bulk query over annotations. Per group of variables: the rows where
 * *all* `variables` have a live value ("finished").
 *
 * - `level: "unit"` (default): per (unit, coder). A group is a unit loop's
 *   questions: which units coders finished.
 * - `level: "coder"`: per coder, over coder-level values (survey questions,
 *   random conditions; `unitId: null`).
 */
export interface FinishedRequest {
  loops: {
    /** Label echoed in the rows: the loop name for unit-level groups. */
    loop: string;
    level?: "unit" | "coder";
    variables: string[];
  }[];
  /** Only this coder's rows. */
  sessionId?: number;
}

export interface Finished {
  loop: string;
  /** `null` for coder-level groups. */
  unitId: number | null;
  sessionId: number;
  /** Earliest `created` of the group's live values. Orders a coder's progress. */
  created: Date;
}

/**
 * One unit's answers from one coder: upserts a live value per given
 * variable; variables not given are left as they are. The runtime only
 * writes complete units (every variable of the loop, `skip` for unasked
 * questions).
 */
export interface AnnotationWrite {
  unitId: number;
  sessionId: number;
  variables: Record<string, VariableValue>;
  /** The deployed design the coder answered under. */
  designVersionId: number;
  /** The unit version the coder saw (`Store.servedVersion`). */
  unitVersionId?: number;
  /** The device the answers were given on (`session_devices`). */
  deviceId?: number | null;
  /** How long the coder took per question, as their browser measured it (by variable). */
  timings?: Record<string, AnswerTiming>;
  /** The loops these answers finish the unit in (`Coding`). */
  codings?: string[];
  /** Set by the server, not answered (a unit's drawn Random groups): never changed once written. */
  assigned?: boolean;
}

/** A coder's live answer to a question stop items ask about (`Store.stopAnswers`), with their session values. */
export interface StopAnswer {
  unitId: number;
  sessionId: number;
  variable: string;
  value: VariableValue;
  session: Record<string, string>;
}
