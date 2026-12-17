import type { CoderSessionScope } from "../session/coderSession";
import {
  type SubmitUnitResponse,
  type AnswerTiming,
  coderEndpoints,
  coderAccountEndpoints,
  type StudyContact,
  type EndSessionResponse,
  type EndUnit,
  type SessionResponse,
  type CoderUnitResponse,
  type NextUnitsResponse,
  type DisplayEntry,
  type ContinueLink,
  type SessionDevice,
  type SessionDevices,
  type VariableValue,
  type QuitSessionResponse,
  ReopenSchema,
  StudyContactSchema,
} from "@annotinder/contracts";
import type { z } from "zod";

/**
 * A failed server request, with the server's machine-readable `code` if any
 * (contracts `CoderErrorCode`).
 */
export class CoderApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    /** With `researcher_link`: the study, for its preview. */
    readonly studyId?: number,
    /** With `anonymous_start`: the address the request is signed in with. */
    readonly email?: string,
    /** With `coder_has_session`: the study's contact person, where it shows them. */
    readonly contact?: StudyContact,
  ) {
    super(message);
  }
}

async function toError(res: Response, path: string): Promise<CoderApiError> {
  const text = await res.text();
  try {
    const body = JSON.parse(text) as {
      error?: unknown;
      code?: unknown;
      studyId?: unknown;
      email?: unknown;
      contact?: unknown;
    };
    const message = typeof body.error === "string" ? body.error : text;
    const code = typeof body.code === "string" ? body.code : undefined;
    const studyId = typeof body.studyId === "number" ? body.studyId : undefined;
    const email = typeof body.email === "string" ? body.email : undefined;
    const contact = StudyContactSchema.safeParse(body.contact);
    return new CoderApiError(message, res.status, code, studyId, email, contact.success ? contact.data : undefined);
  } catch {
    return new CoderApiError(`Request to ${path} failed (${res.status}): ${text}`, res.status);
  }
}

/**
 * What the coding runtime needs from the server (docs/client.md §2,
 * docs/api/coder.md). `HttpCoderApi` talks to the real server; tests use an
 * in-memory one (studyManager/fakeCoderServer.ts).
 */
export interface CoderApi {
  getSession(): Promise<SessionResponse>;
  /** The coder's next units in a loop (up to `count`), chosen by the server; empty when the coder is done with it. */
  getNextUnits(loop: string, count?: number): Promise<NextUnitsResponse>;
  /** A unit the coder already has in a loop (e.g. finished in an earlier visit), to navigate back to it. */
  getLoopUnit(loop: string, unitId: number): Promise<CoderUnitResponse>;
  /**
   * A finished unit: answers to every question of the loop (`skip` for
   * hidden ones), with how long each took. The response names an `end` when
   * check units ended the session. `stop`: a save point at that stop item of
   * the loop instead, with answers to the questions above it; the response
   * says whether the coder skips the rest (`stop`).
   */
  postUnitVariables(
    unitId: number,
    variables: Record<string, VariableValue>,
    loop?: string,
    timings?: Record<string, AnswerTiming>,
    stop?: number,
  ): Promise<SubmitUnitResponse | void>;
  /** The coder-level answers, with how long the questions visited since the last post took. */
  postCoderVariables(variables: Record<string, VariableValue>, timings?: Record<string, AnswerTiming>): Promise<void>;
  /** The coder reached an experiment: its condition, drawn by the server (once). */
  assignCondition(name: string): Promise<VariableValue>;
  /** The coder reached an `end` item (`unit`: the unit an end inside a unit loop was reached on), or without one finished the study. */
  endSession(item?: string, unit?: EndUnit): Promise<EndSessionResponse>;
  /** Goes back after finishing, while the server allows it (`reopen`). */
  reopenSession(): Promise<void>;
  /**
   * The coder stops for good (the session ends, if it hadn't). Returns the
   * session's deletion key, also for a session that ended before.
   */
  quitSession(): Promise<QuitSessionResponse>;
  /** Asks for the answers of the session with this deletion key to be deleted. */
  requestDeletion(key: string): Promise<void>;
  /** How the coder's screen looks now (keys, width class, theme): recorded when it changed. */
  postDisplay?(entry: DisplayEntry): Promise<void>;
  /** Opens the session's live updates (Server-Sent Events, studyRunner/useLiveUpdates.ts); not in previews. */
  openEvents?(signal: AbortSignal): Promise<Response>;
}

/** The continue link and devices of a coder who joined by a link (docs/coder-identity.md §4): not offered in previews. */
export interface ContinueApi {
  /** The session's continue link (made the first time). */
  getContinueLink(): Promise<ContinueLink>;
  /** A new continue link: the old one stops working. */
  newContinueLink(): Promise<ContinueLink>;
  /** The session's devices, the oldest first. */
  listDevices(): Promise<SessionDevice[]>;
  /** Removes another device from the session. */
  removeDevice(deviceId: number): Promise<void>;
}

/** Whether an API offers the continue link and devices. */
export const offersContinue = (api: CoderApi): api is CoderApi & ContinueApi =>
  typeof (api as Partial<ContinueApi>).getContinueLink === "function";

export interface HttpCoderApiConfig {
  /** Base URL of the coder API including the deployment, e.g. "/d/k3v9x2m4q7ta" (same origin as the client). */
  baseUrl: string;
  /** The link: creates the coder's session on first use. */
  linkSecret?: string;
  /**
   * The page's other query parameters: the coder id and the design's URL
   * parameters. The server stores the ones it needs when the coder starts.
   */
  urlParams?: Record<string, string>;
  /**
   * Start a new session although this coder already has one elsewhere.
   * Sent until a request succeeded: the server moves this device to a new session.
   */
  newSession?: boolean;
  /**
   * A coder who signs in did so with another account (sent as `x-use-login`
   * until a request succeeded): the device follows the login to its
   * session. A login never names the session of a coder who joined by a link.
   */
  useLogin?: boolean;
  /**
   * A researcher of the study codes on a link without sign-in anyway (sent
   * as `x-researcher-codes` until a request succeeded): the session starts,
   * marked as a researcher's.
   */
  researcherCodes?: boolean;
  /**
   * A signed-in person starts on a link without sign-in (sent as
   * `x-anonymous-start` until a request succeeded): the session starts,
   * not linked to their account.
   */
  anonymousStart?: boolean;
}

/** Required on every coder API request: cross-site forms can't send it (CSRF). */
export const CLIENT_HEADERS = { "x-annotinder": "1" };

function scopeHeaders(scope: { linkSecret?: string }): Record<string, string> {
  const headers: Record<string, string> = {};
  if (scope.linkSecret) headers["x-link-secret"] = scope.linkSecret;
  return headers;
}

/**
 * Asks for the answers of the session with this deletion key to be deleted
 * (`baseUrl` includes the deployment). Needs no session: the key names it.
 */
export async function requestDeletion(baseUrl: string, key: string): Promise<void> {
  const path = coderEndpoints.requestDeletion.path;
  const res = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json", ...CLIENT_HEADERS },
    body: JSON.stringify({ key }),
  });
  if (!res.ok) throw await toError(res, path);
}

type DeviceClaimEndpoint = "checkDeviceClaim" | "deviceClaim";

/**
 * The device's claim of its session's coder, a team's coder without an
 * address or account (`baseUrl` includes the deployment): the join screen
 * (`checkDeviceClaim`) and Join (`deviceClaim`).
 */
export async function deviceClaimRequest<E extends DeviceClaimEndpoint>(
  baseUrl: string,
  endpoint: E,
): Promise<z.infer<(typeof coderEndpoints)[E]["response"]>> {
  const { method, path, response } = coderEndpoints[endpoint];
  const res = await fetch(`${baseUrl}${path}`, { method, credentials: "same-origin", headers: CLIENT_HEADERS });
  if (!res.ok) throw await toError(res, path);
  return response.parse(await res.json()) as z.infer<(typeof coderEndpoints)[E]["response"]>;
}

type AccountEndpoint = keyof typeof coderAccountEndpoints;
type AccountResponse<E extends AccountEndpoint> = z.infer<(typeof coderAccountEndpoints)[E]["response"]>;

/**
 * A request of the signed-in person outside a deployment (`/api/coder/...`,
 * contracts `coderAccountEndpoints`): joining a team's study, their team
 * studies and settings. `params` fill the path (`:deployment`).
 */
export async function accountRequest<E extends AccountEndpoint>(
  apiUrl: string,
  endpoint: E,
  body?: unknown,
  params: Record<string, string> = {},
): Promise<AccountResponse<E>> {
  const { method, path, response } = coderAccountEndpoints[endpoint];
  const filled = path.replace(/:(\w+)/g, (_, name: string) => encodeURIComponent(params[name] ?? ""));
  const res = await fetch(`${apiUrl}${filled}`, {
    method,
    credentials: "same-origin",
    headers: { "content-type": "application/json", ...CLIENT_HEADERS },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!res.ok) throw await toError(res, filled);
  const text = await res.text();
  return response.parse(text ? JSON.parse(text) : undefined) as AccountResponse<E>;
}

/** Talks to a real server implementing the `@annotinder/contracts` endpoint registry over HTTP. */
export class HttpCoderApi implements CoderApi, ContinueApi {
  /** Still to be sent: cleared once a request succeeded, so only one new session is made. */
  private newSession: boolean;
  /** Still to be sent, as `newSession`: the login matters for the request that finds the session. */
  private useLogin: boolean;
  /** Still to be sent, as `newSession`: it starts the session. */
  private researcherCodes: boolean;
  /** Still to be sent, as `newSession`: it starts the session. */
  private anonymousStart: boolean;
  /** The deployment version of the loaded session, sent with every request (`design_changed` after a deploy). */
  private version: number | null = null;

  constructor(private config: HttpCoderApiConfig) {
    this.newSession = config.newSession ?? false;
    this.useLogin = config.useLogin ?? false;
    this.researcherCodes = config.researcherCodes ?? false;
    this.anonymousStart = config.anonymousStart ?? false;
  }

  private headers(): Record<string, string> {
    const headers: Record<string, string> = {
      "content-type": "application/json",
      ...CLIENT_HEADERS,
      ...scopeHeaders(this.config),
    };
    if (this.newSession) headers["x-new-session"] = "1";
    if (this.useLogin) headers["x-use-login"] = "1";
    if (this.researcherCodes) headers["x-researcher-codes"] = "1";
    if (this.anonymousStart) headers["x-anonymous-start"] = "1";
    if (this.version !== null) headers["x-annotinder-version"] = String(this.version);
    const query = new URLSearchParams(this.config.urlParams ?? {}).toString();
    if (query) headers["x-url-params"] = query.slice(0, 2000);
    return headers;
  }

  /** Redeems a continue link: the server adds this device to the session. */
  static async redeemContinue(scope: CoderSessionScope, token: string): Promise<void> {
    const path = coderEndpoints.redeemContinue.path;
    const res = await fetch(`${scope.baseUrl}${path}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json", ...CLIENT_HEADERS, ...scopeHeaders(scope) },
      body: JSON.stringify({ token }),
    });
    if (!res.ok) throw await toError(res, path);
  }

  /** The answer to a request, refused (`CoderApiError`) unless it is ok. */
  private async send(path: string, init?: RequestInit): Promise<Response> {
    const res = await fetch(`${this.config.baseUrl}${path}`, {
      ...init,
      credentials: "same-origin",
      headers: this.headers(),
    });
    if (!res.ok) throw await toError(res, path);
    return res;
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.send(path, init);
    this.newSession = false;
    this.useLogin = false;
    this.researcherCodes = false;
    this.anonymousStart = false;
    if (res.status === 204) return undefined as T;
    return res.json() as Promise<T>;
  }

  async getSession(): Promise<SessionResponse> {
    const session = await this.request<SessionResponse>(coderEndpoints.getSession.path);
    this.version = session.version;
    return session.reopen === undefined ? session : { ...session, reopen: ReopenSchema.parse(session.reopen) };
  }

  async getNextUnits(loop: string, count = 1): Promise<NextUnitsResponse> {
    const query = new URLSearchParams({ count: String(count) });
    const path = coderEndpoints.getNextUnits.path.replace(":loop", encodeURIComponent(loop));
    return this.request<NextUnitsResponse>(`${path}?${query}`);
  }

  async getLoopUnit(loop: string, unitId: number): Promise<CoderUnitResponse> {
    return this.request(
      coderEndpoints.getLoopUnit.path.replace(":loop", encodeURIComponent(loop)).replace(":unitId", String(unitId)),
    );
  }

  async postUnitVariables(
    unitId: number,
    variables: Record<string, VariableValue>,
    loop?: string,
    timings?: Record<string, AnswerTiming>,
    stop?: number,
  ): Promise<SubmitUnitResponse> {
    return this.request(coderEndpoints.postUnitVariables.path, {
      method: "POST",
      body: JSON.stringify({ unitId, loop, variables, timings, stop }),
    });
  }

  async postCoderVariables(
    variables: Record<string, VariableValue>,
    timings?: Record<string, AnswerTiming>,
  ): Promise<void> {
    await this.request(coderEndpoints.postCoderVariables.path, {
      method: "POST",
      body: JSON.stringify({ variables, timings }),
    });
  }

  async assignCondition(name: string): Promise<VariableValue> {
    const path = coderEndpoints.assignCondition.path.replace(":name", encodeURIComponent(name));
    return (await this.request<{ value: VariableValue }>(path, { method: "POST" })).value;
  }

  async endSession(item?: string, unit?: EndUnit): Promise<EndSessionResponse> {
    const body = JSON.stringify({ item, unit });
    const ended = await this.request<EndSessionResponse>(coderEndpoints.endSession.path, { method: "POST", body });
    // `until` comes as text: a date to show
    return ended && { reopen: ReopenSchema.parse(ended.reopen) };
  }

  async reopenSession(): Promise<void> {
    await this.request(coderEndpoints.reopenSession.path, { method: "POST" });
  }

  async quitSession(): Promise<QuitSessionResponse> {
    return this.request(coderEndpoints.quitSession.path, { method: "POST" });
  }

  requestDeletion(key: string): Promise<void> {
    return requestDeletion(this.config.baseUrl, key);
  }

  openEvents(signal: AbortSignal): Promise<Response> {
    return this.send(coderEndpoints.coderEvents.path, { signal });
  }

  async postDisplay(entry: DisplayEntry): Promise<void> {
    await this.request(coderEndpoints.postDisplay.path, { method: "POST", body: JSON.stringify(entry) });
  }

  async getContinueLink(): Promise<ContinueLink> {
    return this.request(coderEndpoints.getContinueLink.path);
  }

  async newContinueLink(): Promise<ContinueLink> {
    return this.request(coderEndpoints.newContinueLink.path, { method: "POST" });
  }

  async listDevices(): Promise<SessionDevice[]> {
    return (await this.request<SessionDevices>(coderEndpoints.listDevices.path)).devices;
  }

  async removeDevice(deviceId: number): Promise<void> {
    const path = coderEndpoints.removeDevice.path.replace(":deviceId", String(deviceId));
    await this.request(path, { method: "DELETE" });
  }
}
