import { UserSettingsSchema } from "../userSettings.js";
import { z } from "zod";
import { CoderUnitResponseSchema } from "../unit.js";
import { PostUnitVariablesSchema, PostCoderVariablesSchema, VariableValueSchema } from "../variableValue.js";
import {
  SessionResponseSchema,
  CoderStudySchema,
  EndSessionSchema,
  EndSessionResponseSchema,
  QuitSessionResponseSchema,
  DeletionKeySchema,
  ContinueLinkSchema,
  RedeemContinueSchema,
  RedeemContinueResponseSchema,
  SessionDevicesSchema,
  DisplayEntrySchema,
  CheckEndSchema,
} from "../session.js";
import { CoderEventSchema } from "../coderEvents.js";
import {
  JoinCheckSchema,
  JoinRequestSchema,
  JoinedSchema,
  LeaveRequestSchema,
  TeamOverviewSchema,
  TeamSettingsSchema,
} from "../connections.js";

/** The most units handed out (and, in a shared queue, leased) to a coder at once. */
export const MAX_UNIT_BATCH = 20;

/** Query of `GET /loop/:loop/next`. */
export const NextUnitQuerySchema = z.object({
  /** How many of the coder's next units (a batch): the client asks again before it runs out. */
  count: z.coerce.number().int().min(1).max(MAX_UNIT_BATCH).default(1),
});

/**
 * The coder's next units in a loop, in order; empty when they are done
 * with it. With group sets, the coder's groups (groups.ts; given at their
 * first unit block): `$coder.groups` from then on.
 */
export const NextUnitsResponseSchema = z.object({
  units: z.array(CoderUnitResponseSchema),
  groups: z.record(z.string(), z.string()).optional(),
});
export type NextUnitsResponse = z.infer<typeof NextUnitsResponseSchema>;
export type NextUnitQuery = z.infer<typeof NextUnitQuerySchema>;

/** The answer to a submitted unit (`postUnitVariables`). */
export const SubmitUnitResponseSchema = z.object({
  /** Check units ended the session (health ran out): the check's end. */
  checkEnd: CheckEndSchema.optional(),
  /**
   * The coder's units changed since they last loaded the session (the
   * researcher gave them units or took some away): the client loads the
   * session again to see what is open now.
   */
  unitsChanged: z.literal(true).optional(),
  /** At a stop item (`PostUnitVariables.stop`): its rule holds, so the coder skips the rest of the unit. */
  stop: z.literal(true).optional(),
});
export type SubmitUnitResponse = z.infer<typeof SubmitUnitResponseSchema>;

/**
 * The coder API (docs/api/coder.md): served by the server under
 * `/d/<deploymentId>`, called by the client's coding screen (`HttpCoderApi`).
 * Paths are relative to that base: a coder is tied to one deployment by the
 * URL, and to one session by their session cookie.
 */
export const coderEndpoints = {
  getSession: { method: "GET", path: "/session", request: z.void(), response: SessionResponseSchema },
  /**
   * This device's session in the deployment, summarized for the coder's
   * home (404 without one). Never starts a session. `x-url-params` with the
   * coder id finds the session of a link that carries one.
   */
  getSummary: { method: "GET", path: "/summary", request: z.void(), response: CoderStudySchema },
  getNextUnits: {
    method: "GET",
    path: "/loop/:loop/next",
    query: NextUnitQuerySchema,
    request: z.void(),
    response: NextUnitsResponseSchema,
  },
  /** A unit the coder already has in this loop (finished or in progress), e.g. to go back to it after resuming. */
  getLoopUnit: {
    method: "GET",
    path: "/loop/:loop/units/:unitId",
    request: z.void(),
    response: CoderUnitResponseSchema,
  },
  /**
   * A finished unit, or a save point at a stop item (`stop`: the answer says
   * whether the coder skips the rest). When check units ended the session (health ran out),
   * the check's end (practice is checked in the browser).
   */
  postUnitVariables: {
    method: "POST",
    path: "/variables/unit",
    request: PostUnitVariablesSchema,
    response: SubmitUnitResponseSchema,
  },
  postCoderVariables: {
    method: "POST",
    path: "/variables/coder",
    request: PostCoderVariablesSchema,
    response: z.void(),
  },
  /**
   * The coder reached an experiment (in the flow of the design): the
   * server assigns its condition now, once (random or balanced, counting
   * only coders who reached it; stratified by the answers saved so far; or
   * the URL parameter's value), and returns it. Reached again: the same value.
   */
  assignCondition: {
    method: "POST",
    path: "/experiment/:name",
    request: z.void(),
    response: z.object({ value: VariableValueSchema }),
  },
  /** The coder reached an `end` item: the session is over (screened out or complete). */
  endSession: { method: "POST", path: "/end", request: EndSessionSchema, response: EndSessionResponseSchema },
  /** Goes back after finishing (while the session's `reopen` allows it): the session is open again. */
  reopenSession: { method: "POST", path: "/reopen", request: z.void(), response: z.void() },
  /**
   * The coder stops for good: the session ends (if it hadn't). Returns the
   * session's deletion key, also for a session that ended before.
   */
  quitSession: { method: "POST", path: "/quit", request: z.void(), response: QuitSessionResponseSchema },
  /**
   * No session needed: asks for the answers of the session with this
   * deletion key to be deleted (404 `deletion_key_invalid`). The researcher
   * decides on the request.
   */
  requestDeletion: { method: "POST", path: "/deletion", request: DeletionKeySchema, response: z.void() },
  /**
   * No session needed: the join screen for the team's coder whose session
   * this device has, who has no address or account (after 409
   * `claim_device`; docs/coder-identity.md §5). 401 `auth_required` without
   * a login; 404 `claim_invalid` on any other device.
   */
  checkDeviceClaim: { method: "POST", path: "/claim/check", request: z.void(), response: JoinCheckSchema },
  /**
   * Joins as that coder, as a claim link does: linked to the login, with its
   * address. 409 `coder_exists` when the login is a coder of the study
   * already, or its address is another coder's.
   */
  deviceClaim: { method: "POST", path: "/claim", request: z.void(), response: JoinedSchema },
  /**
   * Live updates: Server-Sent Events while the session is open (`access`,
   * `units`, `deployed`; the client then asks again). Never starts a
   * session. 503 `streams_full` when the server has as many open as
   * it allows: the client checks now and then instead. Not JSON: read as a stream.
   */
  coderEvents: { method: "GET", path: "/events", request: z.void(), response: CoderEventSchema },
  /** How the coder's screen looks now (keys, width class, theme): recorded when it changed. */
  postDisplay: { method: "POST", path: "/display", request: DisplayEntrySchema, response: z.void() },
  /** The session's continue link (403 `continue_not_allowed` for coders who sign in); made the first time. */
  getContinueLink: { method: "GET", path: "/continue", request: z.void(), response: ContinueLinkSchema },
  /** A new continue link: the old one stops working. */
  newContinueLink: { method: "POST", path: "/continue/new", request: z.void(), response: ContinueLinkSchema },
  /** No session needed: adds this device to the continue link's session (404 `continue_invalid`). */
  redeemContinue: {
    method: "POST",
    path: "/continue/redeem",
    request: RedeemContinueSchema,
    response: RedeemContinueResponseSchema,
  },
  /** The session's devices (403 `continue_not_allowed` for coders who sign in). */
  listDevices: { method: "GET", path: "/devices", request: z.void(), response: SessionDevicesSchema },
  /** Removes another device from the session (400 `device_current` for this one; 404 for one not in the session). */
  removeDevice: { method: "DELETE", path: "/devices/:deviceId", request: z.void(), response: z.void() },
} as const;

export type CoderEndpointName = keyof typeof coderEndpoints;

/**
 * Outside a deployment (`/api/coder/...`): a signed-in coder's
 * studies on any device, by their login (401 without a login).
 */
export const coderAccountEndpoints = {
  listSessions: { method: "GET", path: "/coder/sessions", request: z.void(), response: z.array(CoderStudySchema) },
  /**
   * The join screen of a team's study (docs/coder-identity.md §5): its title
   * and researchers. For a login the study's researchers invited, one its
   * self sign-up takes (with the `link`), a claim link's holder (`token`; 404
   * `claim_invalid`), or a researcher of the study. 403 `email_not_allowed`
   * for anyone else, `coder_left` for a coder who left.
   */
  checkJoin: { method: "POST", path: "/coder/join/check", request: JoinRequestSchema, response: JoinCheckSchema },
  /**
   * Joins as `checkJoin` allows: the coder is joined, signed up or claimed,
   * and connected with the study's researchers. 409 `coder_exists` for a
   * claim when the login is a coder of the study already, or its address is
   * another coder's.
   */
  join: { method: "POST", path: "/coder/join", request: JoinRequestSchema, response: JoinedSchema },
  /** The coder's team studies, connections and who may see their details. */
  getTeam: { method: "GET", path: "/coder/team", request: z.void(), response: TeamOverviewSchema },
  /** Leaves a team's study (no more units), and with `deleteData` asks for the coder's data to be deleted. 404: not their study. */
  leaveTeamStudy: {
    method: "POST",
    path: "/coder/team/:deployment/leave",
    request: LeaveRequestSchema,
    response: z.void(),
  },
  /** Who may see the coder's name and address among their connections. */
  putTeamSettings: {
    method: "PUT",
    path: "/coder/team/settings",
    request: TeamSettingsSchema,
    response: TeamSettingsSchema,
  },
  /** The logged-in person's own settings (theme, keys), on every device (401 without a login). */
  getSettings: { method: "GET", path: "/coder/settings", request: z.void(), response: UserSettingsSchema },
  /** Replaces them. */
  putSettings: { method: "PUT", path: "/coder/settings", request: UserSettingsSchema, response: UserSettingsSchema },
} as const;
