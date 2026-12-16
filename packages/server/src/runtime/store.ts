import type { DeviceDetails } from "../shared/devices.js";
import {
  type ConditionSource,
  type DeletionRequest,
  type DisplayEntry,
  type SessionDevice,
  type SessionEnd,
  type VariableValue,
  type ServedKind,
} from "@annotinder/contracts";
import type {
  AnnotationWrite,
  Coder,
  Coding,
  CoderValue,
  CoderValuesWrite,
  CoderAssignments,
  DeploymentSpec,
  Finished,
  FinishedRequest,
  ResolveCoderRequest,
  Lease,
  ResolvedCoder,
  ContinuedSession,
  StopAnswer,
  Unit,
} from "./types.js";

/**
 * What the runtime reads from and writes to the database, for one study: the
 * database (DbStore), or a preview's in-memory stand-in (preview.ts). Async,
 * like any database driver.
 */
export interface Store {
  getDeployment(): Promise<DeploymentSpec>;
  /**
   * What tells whether the deployment changed since it was read: its
   * version, annotation epoch and revision (`deployments.revision`), and
   * whether the study is suspended. Read on every request, so every server
   * process sees a change at once. Null: no cheap check (previews), read
   * the deployment itself.
   */
  deploymentStamp(): Promise<string | null>;
  /** Units by id, as deployed: their current versions (`live`; else the drafts, for previews). Unknown ids are left out. */
  getUnits(ids: number[], live: boolean): Promise<Unit[]>;
  /** All coders (for researcher status). */
  listCoders(): Promise<Coder[]>;
  /**
   * Who a session's coder is, for their own session (`$session.coder_name`,
   * `participant_id`, `pseudo_id`, `email`): read from the coder, never
   * stored with the session (sessionValues.ts `identityValues`).
   */
  sessionIdentity(coder: Coder): Promise<Record<string, string>>;
  /** The coder for a coder key, created from a link on first use (docs/coder-identity.md). */
  resolveCoder(request: ResolveCoderRequest): Promise<ResolvedCoder>;
  /**
   * Adds a device to a session (a continue link), with its keys: they now
   * find this coder. Returns the device's row (its first key's).
   */
  addDevice(sessionId: number, coderKeys: string[], device: DeviceDetails): Promise<number | null>;
  /** The session's devices (a device once, by its first row), the oldest first; `current`: the one with row `currentRow`. */
  listDevices(sessionId: number, currentRow: number | null): Promise<SessionDevice[]>;
  /** Removes a device (by its first row) from the session: its keys no longer find it. */
  removeDevice(sessionId: number, deviceId: number): Promise<void>;
  /** Marks that the coder reached a loop (`CoderAssignments`, by loop key), next to the others. */
  routeCoder(sessionId: number, loop: string, assignment: CoderAssignments[string]): Promise<void>;
  /**
   * Adds a value to the coder's session values (a group of Random groups
   * that gets units, once assigned), unless it has one already: returns the
   * value it has. A session value never changes, so its units don't either.
   */
  setSessionValue(sessionId: number, name: string, value: string): Promise<string>;
  /**
   * Stores how the session ended (null: reopened). The first time it is
   * complete stays (`coder_sessions.first_completed`), also once reopened.
   */
  setEnded(sessionId: number, ended: SessionEnd | null): Promise<void>;
  /** Stores how many units the coder has in the loops they reached (`Coder.knownUnits`). */
  setKnownUnits(sessionId: number, count: number): Promise<void>;
  /** The session's continue key (docs/coder-identity.md §4): `made` becomes it if it has none. */
  continueKey(sessionId: number, made: string): Promise<string>;
  /** Gives the session a new continue key: the old one stops working. */
  replaceContinueKey(sessionId: number, key: string): Promise<void>;
  /** The session a continue key is of, if any. */
  continuedSession(key: string): Promise<ContinuedSession | null>;
  /** Writes coder-level values (answers outside unit loops, assigned values): answer rows without a unit. Assigned and frozen ones stay. */
  putCoderValues(write: CoderValuesWrite): Promise<void>;
  /** The coder's live coder-level answers, by variable. */
  coderValues(sessionId: number): Promise<Record<string, CoderValue>>;
  /** Freezes these coder-level answers of the coder (`CoderValue.frozen`). */
  freezeCoderValues(sessionId: number, names: string[]): Promise<void>;
  /** Records the coder's request to delete their answers (a new request replaces a postponed one). */
  requestDeletion(sessionId: number, request: DeletionRequest): Promise<void>;
  /** The session's deletion key (what a coder who quit asks for deletion with): `made` becomes it if it has none. */
  deletionKey(sessionId: number, made: string): Promise<string>;
  /** Records the deletion request of the session with this deletion key; false: no session has it. */
  requestDeletionByKey(key: string, request: DeletionRequest): Promise<boolean>;
  /**
   * Stores where the coder's condition in an experiment came from (the
   * link, or a draw), unless stored already.
   */
  setConditionSource(sessionId: number, name: string, source: ConditionSource): Promise<void>;
  /** Records how the coder's screen looks now, if it changed (at most MAX_DISPLAY_CHANGES). */
  recordDisplay(sessionId: number, entry: DisplayEntry): Promise<void>;
  listFinished(request: FinishedRequest): Promise<Finished[]>;
  /** One coder's live answers for one unit, by variable (empty if none). */
  unitAnswers(sessionId: number, unitId: number): Promise<Record<string, VariableValue>>;
  /** Units the coder has live answers of their own for (not only drawn Random groups). */
  answeredUnits(sessionId: number): Promise<number[]>;
  /**
   * Every coder's live answers to these questions (those stop items ask
   * about: stops.ts), of one unit or all, with their session values.
   */
  stopAnswers(filter: { variables: string[]; unitId?: number }): Promise<StopAnswer[]>;
  /** Writes one unit's answers, and the codings they finish (`AnnotationWrite.codings`), together. */
  putAnnotation(write: AnnotationWrite): Promise<void>;
  /**
   * Finished codings, oldest first: in these loops, of a coder, or both.
   * `withSession`: with the coders' session values (`Coding.session`).
   */
  listCodings(filter: { loops?: string[]; sessionId?: number; withSession?: boolean }): Promise<Coding[]>;
  /** What the stored codings were derived under (the design's loops and the annotation epoch), if anything. */
  codingsBasis(): Promise<string | null>;
  /** Replaces all codings of the study, derived under `basis`. */
  replaceCodings(basis: string, codings: Coding[]): Promise<void>;
  /** The leases of these queues (all coders'), or one coder's. Also expired ones. */
  listLeases(filter: { sets?: string[]; sessionId?: number }): Promise<Lease[]>;
  /**
   * Stores leases (a coder holds up to a batch per queue), or renews them.
   * Abandoned ones go: those of ended sessions, and those that expired more
   * than a day before `now` (until then an expired lease still lets its
   * coder submit the unit).
   */
  putLeases(leases: Lease[], now: Date): Promise<void>;
  /**
   * Per coder who has a value for `variables[0]` (a random condition): their
   * values of `variables`, their session values (for a stratified
   * `balanced` assignment), and where they stand (`DrawnCoder`).
   */
  coderValuesOf(variables: string[]): Promise<DrawnCoder[]>;
  /** The sessions that have groups (contracts `groupValueName`), with where they stand: who takes a place in a group. */
  groupedCoders(): Promise<GroupedCoder[]>;
  /**
   * Runs `fn` in one transaction holding a lock on `key` (in this study), with
   * a store that works in that transaction. For decisions that count other
   * coders: picking divided units, a balanced draw. The
   * lock is a database lock, so it holds across server processes. `long`:
   * work that is long by nature (rederiving a study's codings), which the
   * database's time limits don't end.
   */
  locked<T>(key: string, fn: (store: Store) => Promise<T>, options?: { long?: boolean }): Promise<T>;
  /**
   * Records that a unit was handed to the coder, in this version: when it
   * first was (the server's bound on their time: docs/coder-identity.md
   * §10) and what it was to them then (`kind`), and the version last shown
   * (stored with their answers).
   */
  recordServe(sessionId: number, unitId: number, unitVersionId: number, kind: ServedKind): Promise<void>;
  /** The unit version last shown to the coder (`recordServe`), if any. */
  servedVersion(sessionId: number, unitId: number): Promise<number | null>;
  /** Refuses answers that are too large, or that would take the study past its limit on answers (shared/limits.ts). */
  checkAnswers(variables: Record<string, VariableValue>): Promise<void>;
}

/** A coder who was drawn or given groups, with their session values, and where they stand. */
export interface GroupedCoder extends Pick<Coder, "ended" | "started" | "firstCompleted" | "blocked"> {
  session: Record<string, string>;
}

/** A coder who has a random condition, for a balanced draw: their values too. */
export interface DrawnCoder extends GroupedCoder {
  values: Record<string, VariableValue>;
}

/** A lease that expired before this is abandoned (`Store.putLeases`): a day before `now`. */
export const abandonedBefore = (now: Date) => new Date(now.getTime() - 24 * 60 * 60_000);
