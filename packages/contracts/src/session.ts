import { z } from "zod";
import { IdSchema } from "./common.js";
import { CoderCodebookSchema } from "./design/coderCodebook.js";
import { JoinedBySchema, StudyKindSchema } from "./studyKind.js";
import { VariableValueSchema } from "./variableValue.js";

/**
 * Per-unit_loop progress: the unit ids this coder has finished in that loop,
 * in the order they were coded. Which unit comes next is decided by the study
 * server (`GET /loop/:loop/next`).
 */
export const LoopProgressSchema = z.object({
  /** The unit loop's id (`unitLoops`). */
  loop: z.string(),
  doneUnitIds: z.array(IdSchema),
  /**
   * How many units this coder will get in the loop, if known: the size of
   * their set plus the overlap, or in a shared queue `unitsPerCoder.max`
   * plus the overlap. Null when it depends on other coders (a shared queue
   * without `unitsPerCoder.max`) or the coder isn't routed yet.
   */
  totalUnits: z.number().int().nonnegative().nullable().optional(),
  /**
   * The units of the loop the coder has and hasn't finished: new units, and
   * units opened again by a design change. Null when that depends on other
   * coders (divided units) or the coder isn't routed yet.
   */
  openUnits: z.number().int().nonnegative().nullable().optional(),
});

/** The unit an `end` item inside a unit loop was reached on: the loop's key and the unit id. */
export const EndUnitSchema = z.object({ loop: z.string().min(1), id: IdSchema });
export type EndUnit = z.infer<typeof EndUnitSchema>;

/**
 * How a session ended: at an `end` item (its name and outcome, screened out
 * or complete), at a check's end (`check`: its loop's key; screened
 * out), or because the coder quit (`quit`, no item). `unit`: an end inside
 * a unit loop was reached on this unit, so the ending can be shown again
 * with the unit's values (its message may use them).
 */
export const SessionEndSchema = z.object({
  item: z.string().optional(),
  check: z.string().optional(),
  unit: EndUnitSchema.optional(),
  outcome: z.enum(["screenout", "complete", "quit"]),
  at: z.coerce.date(),
});
export type SessionEnd = z.infer<typeof SessionEndSchema>;

/**
 * A coder's request to delete their answers (`POST /deletion`, with the
 * deletion key they got when they quit). The researcher deletes the coder's data now, or
 * later (the request is then no longer brought up, but stays). Not deleted automatically: the
 * researcher may already hold the data elsewhere, and a request could
 * otherwise undo paid panel work at once.
 */
/** A study's contact person, as coders see them (docs/coder-identity.md §2). */
export const StudyContactSchema = z.object({ name: z.string().nullable(), email: z.string() });
export type StudyContact = z.infer<typeof StudyContactSchema>;

export const DeletionRequestSchema = z.object({
  at: z.coerce.date(),
  /** Set when the researcher chose to delete later: the request stays, but is no longer brought up. */
  postponedAt: z.coerce.date().nullable().optional(),
});
export type DeletionRequest = z.infer<typeof DeletionRequestSchema>;

/**
 * How a coder's screen looked (docs/client.md §4 "Display"), sent by the
 * coding screen when it starts and when it changes: their keys for answers;
 * where the study lets them choose, their theme. Recorded with a timestamp
 * on the session.
 */
export const DisplayEntrySchema = z.object({
  keys: z.string().min(1).max(20),
  theme: z.enum(["light", "dark"]).optional(),
});
export type DisplayEntry = z.infer<typeof DisplayEntrySchema>;
/** A recorded change of display: the entry and when (ISO time). */
export const DisplayChangeSchema = DisplayEntrySchema.extend({ at: z.string() });
export type DisplayChange = z.infer<typeof DisplayChangeSchema>;
/** At most this many changes are recorded per session (resizing can't flood it). */
export const MAX_DISPLAY_CHANGES = 100;

/**
 * Response of `POST /quit`: the session's deletion key. With it the coder
 * can ask for their answers to be deleted, now or later, on any device
 * (`POST /deletion`; the client's deletion link carries it).
 */
export const QuitSessionResponseSchema = z.object({ deletionKey: z.string() });
export type QuitSessionResponse = z.infer<typeof QuitSessionResponseSchema>;

/** Body for `POST /deletion`: the deletion key of a session that was quit. */
export const DeletionKeySchema = z.object({ key: z.string().min(16).max(128) });
export type DeletionKey = z.infer<typeof DeletionKeySchema>;

/** Body for `POST /end`: the `end` item the coder reached; without one, they finished the study. */
export const EndSessionSchema = z.object({ item: z.string().min(1).optional(), unit: EndUnitSchema.optional() });

/**
 * Whether the coder can go back after the session ended (`POST /reopen`):
 * null: not (screened out, quit, or the study's reopen time after
 * finishing is over); `until` null: always (the study keeps sessions open).
 */
export const ReopenSchema = z.object({ until: z.coerce.date().nullable() }).nullable();
export type Reopen = z.infer<typeof ReopenSchema>;

/** Response of `POST /end`. */
export const EndSessionResponseSchema = z.object({ reopen: ReopenSchema });
export type EndSessionResponse = z.infer<typeof EndSessionResponseSchema>;

/**
 * A check's end (the loop's `checkAnswers.health`), as coders get it: its
 * message (a template, like an end item's) and where it sends them (a
 * deployment setting's URL filled in).
 */
export const CheckEndSchema = z.object({ message: z.string().optional(), redirectUrl: z.string().optional() });
export type CheckEnd = z.infer<typeof CheckEndSchema>;

/**
 * A coder's access to the study (docs/coder-identity.md §2, "The study's
 * coders"): `open` (they can code), `finished` (they completed and can't go
 * back, or stopped for good), `screened_out` (an end with outcome
 * screen-out), `blocked` (the researchers blocked them), `paused` (the
 * study is paused) or `timed_out` (their time to finish is over before
 * they completed the study).
 */
export const CoderAccessSchema = z.enum(["open", "finished", "screened_out", "blocked", "paused", "timed_out"]);
export type CoderAccess = z.infer<typeof CoderAccessSchema>;

/**
 * Where a coder stands (`CoderAccess`): blocked first, then how their
 * session ended (`canReopen`: a completed session they can still go back
 * to counts as open), then their time to finish (`pastDeadline`; a coder
 * who completed the study once stays finished), then whether the study is
 * paused.
 */
export function coderAccess(coder: {
  blocked: boolean;
  ended: Pick<SessionEnd, "outcome"> | null;
  canReopen: boolean;
  paused: boolean;
  pastDeadline: boolean;
  completedOnce: boolean;
}): CoderAccess {
  if (coder.blocked) return "blocked";
  if (coder.ended?.outcome === "screenout") return "screened_out";
  if (coder.ended && !coder.canReopen) return "finished";
  if (coder.pastDeadline) return coder.completedOnce || coder.ended ? "finished" : "timed_out";
  return coder.paused ? "paused" : "open";
}

/**
 * A study's time to finish (its Settings, "Time limits"): minutes after a
 * coder starts, and a date to finish before. Either or both; null: no limit.
 */
export interface TimeToFinish {
  finishMinutes: number | null;
  finishBy: Date | null;
}

/** When a coder who started at `started` has to be finished: the earlier of the two limits; null: no limit. */
export function finishDeadline(started: Date, limits: TimeToFinish): Date | null {
  return earliest(
    limits.finishMinutes === null ? null : started.getTime() + limits.finishMinutes * 60_000,
    limits.finishBy?.getTime() ?? null,
  );
}

/** The earliest of these times (epoch ms; null: none); null when there is none. */
function earliest(...times: (number | null)[]): Date | null {
  const set = times.filter((t): t is number => t !== null);
  return set.length > 0 ? new Date(Math.min(...set)) : null;
}

/**
 * Until when an ended session can be opened again (`Reopen`): after
 * completing it, within the study's reopen time (`reopenMinutes`; null:
 * always), and never past the coder's time to finish (`deadline`). Not
 * after a screen-out, stopping for good, or asking for deletion.
 */
export function reopenOf(
  session: { ended: Pick<SessionEnd, "outcome" | "at"> | null; deletionRequest: unknown },
  reopenMinutes: number | null,
  now: number,
  deadline: Date | null = null,
): Reopen {
  const { ended } = session;
  if (!ended || ended.outcome !== "complete" || session.deletionRequest) return null;
  const until = earliest(
    reopenMinutes === null ? null : new Date(ended.at).getTime() + reopenMinutes * 60_000,
    deadline?.getTime() ?? null,
  );
  if (until === null) return { until: null };
  return until.getTime() > now ? { until } : null;
}

/** How signing in stands in a session (`SessionResponse.signIn`): `required` for a coder who signs in, else `none`. */
export const SignInSchema = z.enum(["required", "none"]);
export type SignIn = z.infer<typeof SignInSchema>;

/**
 * What an ended session's end screen shows, after a reload: the values its
 * message and redirect link use (`$var`, and with an end inside a unit loop
 * the unit's `$unit` fields and answers). A session that ended gets no more
 * than this, unless its study keeps sessions open.
 */
export const EndValuesSchema = z.object({
  variables: z.record(z.string(), VariableValueSchema),
  unit: z
    .object({ data: z.record(z.string(), z.unknown()), variables: z.record(z.string(), VariableValueSchema) })
    .nullable(),
});
export type EndValues = z.infer<typeof EndValuesSchema>;
export type EndSession = z.infer<typeof EndSessionSchema>;

/** Response for `GET /session`. */
export const SessionResponseSchema = z.object({
  sessionId: IdSchema,
  /** The deployed codebook coders get now: its coder codebook (only what coding needs). */
  codebook: CoderCodebookSchema,
  /**
   * The deployment's version: bumped on every deploy. The client sends it
   * back as `x-annotinder-version`; after a deploy the server answers
   * 409 `design_changed`, and the client loads the session again
   * (docs/api/coder.md).
   */
  version: z.number().int().positive(),
  progress: z.array(LoopProgressSchema),
  /**
   * The coder's coder-level variables so far, including drawn random
   * conditions (experiments), so conditions in the client can use them.
   */
  variables: z.record(z.string(), VariableValueSchema).default({}),
  /**
   * Coder-level answers that can't be changed any more: units were coded
   * with them (`loopDependencies`). The server ignores new values for them.
   */
  frozen: z.array(z.string()).default([]),
  /** Set once the coder reached an `end` item (`POST /end`) or quit (`POST /quit`): the session is over. */
  ended: SessionEndSchema.nullable().optional(),
  /** Set once the coder asked for their answers to be deleted. */
  deletionRequest: DeletionRequestSchema.nullable().optional(),
  /** `$session` values: the URL parameters, `coder` and `source` when the session has them. */
  session: z.record(z.string(), z.string()).default({}),
  /** The address the coder signed in with (docs/coder-identity.md §5); null for a coder who joined by the link. Signed-in coders continue on any device by signing in there. */
  login: z.string().nullable().optional(),
  /**
   * Signing in, in this session: `required` (a coder who signs in); `none`,
   * a coder who joined by the link (and previews). Absent: none.
   */
  signIn: SignInSchema.optional(),
  /** How the session's coder came in (studyKind.ts); absent in previews. */
  joinedBy: JoinedBySchema.optional(),
  /** With `ended`: what its end screen shows. */
  endValues: EndValuesSchema.nullable().optional(),
  /** With `ended.check`: that check's end. */
  checkEnd: CheckEndSchema.nullable().optional(),
  /** Where the coder stands (`CoderAccess`): anything but `open` shows a closed screen. */
  access: CoderAccessSchema,
  /** With access `blocked`: what the coder is told (the researchers' text, or `DEFAULT_BLOCK_MESSAGE`). */
  blockMessage: z.string().nullable().optional(),
  /** The study's contact person (`StudyContact`; null: not shown): whom a coder the study is closed to can write to. */
  contact: StudyContactSchema.nullable().optional(),
  /** With `ended`: whether the coder can go back. */
  reopen: ReopenSchema.optional(),
  /** When the coder's time to finish ends (`finishDeadline`); null: no limit. */
  deadline: z.coerce.date().nullable().optional(),
  /**
   * The coder got units since they last loaded the session (the researcher
   * added or moved units to them): how many, and the deployment's message
   * for it (its `{n}` filled in). Sent once. A finished session that can
   * be reopened is opened again for them.
   */
  newUnits: z.object({ count: z.number().int().positive(), message: z.string() }).nullable().optional(),
});
export type SessionResponse = z.infer<typeof SessionResponseSchema>;

/**
 * Machine-readable `code` in error responses (`{ error, code }`) that the
 * client handles specially (docs/coder-identity.md).
 */
export const CoderErrorCodeSchema = z.enum([
  /** The coder id already has a session (409, with the study's `contact` if it shows one); retry with `x-new-session: 1` to start another. */
  "coder_has_session",
  /** The coder id has as many sessions in the study as one coder can have (5): no new one, also with `x-new-session` (403). */
  "coder_session_limit",
  /**
   * The request's login is a researcher of the study, on a link without sign-in,
   * before a session starts (409, with the study's `studyId`, for its
   * preview): retry with `x-researcher-codes: 1` to code anyway, in a
   * session marked as a researcher's.
   */
  "researcher_link",
  /** New coders sign in in this study. */
  "auth_required",
  /**
   * The request is signed in, on a link without sign-in, before a session
   * starts (409, with the login's `email`): the coder takes part
   * anonymously. Retry with `x-anonymous-start: 1` to start.
   */
  "anonymous_start",
  /**
   * The researchers blocked the coder (403; the error is their message). They
   * can still load the session, stop for good, ask for deletion, and use the
   * continue link and devices; nothing else.
   */
  "coder_blocked",
  /**
   * The coder's time to finish is over (403). Like a blocked coder, they can
   * still load the session, stop for good, ask for deletion, and use the
   * continue link and devices; nothing else. Their answers stay.
   */
  "time_up",
  /**
   * The login isn't one of the team's coders, and can't sign up (self
   * sign-up is off, or the address isn't at its domain): "This email
   * address has no access to this study".
   */
  "email_not_allowed",
  /**
   * The login may join the team's study but hasn't (409): an invited coder,
   * one self sign-up takes, or a researcher of the study. The join screen
   * (`coderAccountEndpoints.checkJoin`, `join`) comes first.
   */
  "join_required",
  /**
   * The link is a claim link of a team's coder (409; so is a coder's
   * personal link from 0.10): it opens as one, `/code/<deployment>/join?key=<secret>`.
   */
  "claim_link",
  /**
   * This device has the session of a team's coder who has no address or
   * account (409): signing in and Join make the login that coder, with their
   * answers (`coderEndpoints.checkDeviceClaim`, `deviceClaim`).
   */
  "claim_device",
  /** The coder left the study (403): no more units; their answers stay unless they asked for deletion. */
  "coder_left",
  /** The login is one of the team's coders, who get the units the researchers give them, and has none yet (403). */
  "no_units_yet",
  /** No link (a new session needs one), or an unknown link secret: 404. */
  "link_not_found",
  /** The researchers revoked the link: no new sessions (403). */
  "link_revoked",
  /** The link is retired: no new sessions (403). */
  "link_inactive",
  /** The device's session key belongs to another study (403). */
  "coder_key_invalid",
  /** Unknown continue link: a new one was made, or the session is gone (404). */
  "continue_invalid",
  /** Unknown deletion key (404). */
  "deletion_key_invalid",
  /** Coders who sign in have no continue link or device list: they sign in on the other device (403). */
  "continue_not_allowed",
  /** A coder can't remove the device they are on from their session (400). */
  "device_current",
  /** A new design version was deployed since the session was loaded: load it again. */
  "design_changed",
  /** The session has no units in this loop: a coder with a set of their own, without units in `coder_set`. */
  "not_assigned",
  /** The coder reached an `end` item or quit: no more units or answers. */
  "session_ended",
  /** The session ended and its study closes finished sessions: its answers can't be looked at again. */
  "session_closed",
  /** Preview only: the latest design version has issues, so it can't run. */
  "design_invalid",
  /** The design requires a URL parameter the link doesn't have. */
  "url_param_missing",
  /** A URL parameter's value isn't one the design accepts (its values, pattern or length). */
  "url_param_invalid",
  /** The researchers paused the study: no new sessions or units until they resume it (what is open can be saved). */
  "study_paused",
  /** An admin suspended the study (docs/accounts.md). */
  "study_suspended",
  /** The study reached its owner's limit on coders or answers, or a crowd's most coders (`maxCoders`, 403). */
  "study_full",
  /** An answer is larger than the server allows. */
  "answer_too_large",
  /** The request body is larger than the server allows. */
  "request_too_large",
  /** Too many requests from this address: try again after the response's `retry-after` seconds (429). */
  "rate_limited",
]);
export type CoderErrorCode = z.infer<typeof CoderErrorCodeSchema>;

/**
 * The session's continue link (`GET /continue`, `POST /continue/new`): its
 * token. Usable more than once; it works as long as the session can be
 * opened (docs/coder-identity.md §4).
 */
export const ContinueLinkSchema = z.object({ token: z.string() });
export type ContinueLink = z.infer<typeof ContinueLinkSchema>;

/** Body for `POST /continue/redeem` (no coder auth needed). */
export const RedeemContinueSchema = z.object({ token: z.string().min(1) });

/** Response for `POST /continue/redeem`: empty; the server sets the device cookie on the new device. */
export const RedeemContinueResponseSchema = z.object({});

/**
 * A device of the coder's session (`GET /devices`): its coarse details
 * (null: unknown), when it joined, and whether it is the one asking.
 */
export const SessionDeviceSchema = z.object({
  id: z.number().int(),
  deviceType: z.string().nullable(),
  browser: z.string().nullable(),
  os: z.string().nullable(),
  created: z.coerce.date(),
  current: z.boolean(),
});
export type SessionDevice = z.infer<typeof SessionDeviceSchema>;

/** Response for `GET /devices`: the session's devices, the oldest first. */
export const SessionDevicesSchema = z.object({ devices: z.array(SessionDeviceSchema) });
export type SessionDevices = z.infer<typeof SessionDevicesSchema>;

/**
 * A study the coder takes part in, for the coder home (`/code`):
 * this device's session in a deployment (`GET /d/<id>/summary`), or a
 * signed-in coder's studies on any device (`GET /coder/sessions`):
 * their sessions, and the studies they have units in but haven't opened yet (`link`: its secret, to start there; `started` and
 * `lastActive` null). `kind`: the study's coders are a team (signed in) or
 * a crowd. `ended`: how it ended (null: still going); `units`: units
 * finished.
 */
export const CoderStudySchema = z.object({
  deployment: z.string(),
  kind: StudyKindSchema,
  /** The deployed design's public title (`public.title`); null without one. Never the study's name, which is private. */
  title: z.string().nullable(),
  started: z.coerce.date().nullable(),
  lastActive: z.coerce.date().nullable(),
  ended: z.enum(["screenout", "complete", "quit"]).nullable(),
  units: z.number().int().nonnegative(),
  link: z.string().optional(),
});
export type CoderStudy = z.infer<typeof CoderStudySchema>;
