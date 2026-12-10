import type { CoderSessionScope } from "../session/coderSession";
import {
  type SubmitUnitResponse,
  type AnswerTiming,
  coderEndpoints,
  type EndSessionResponse,
  type EndUnit,
  type SessionResponse,
  type CoderUnitResponse,
  type NextUnitsResponse,
  type DisplayEntry,
  type ContinueLink,
  type SessionDevice,
  type SessionDevices,
  type TakeSetResponse,
  type VariableValue,
} from "@annotinder/contracts";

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
  ) {
    super(message);
  }
}

async function toError(res: Response, path: string): Promise<CoderApiError> {
  const text = await res.text();
  try {
    const body = JSON.parse(text) as { error?: unknown; code?: unknown; studyId?: unknown };
    const message = typeof body.error === "string" ? body.error : text;
    const code = typeof body.code === "string" ? body.code : undefined;
    const studyId = typeof body.studyId === "number" ? body.studyId : undefined;
    return new CoderApiError(message, res.status, code, studyId);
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
  getNextUnits(loop: string, count?: number): Promise<CoderUnitResponse[]>;
  /** A unit the coder already has in a loop (e.g. finished in an earlier visit), to navigate back to it. */
  getLoopUnit(loop: string, unitId: number): Promise<CoderUnitResponse>;
  /**
   * A finished unit: answers to every question of the loop (`skip` for
   * hidden ones), with how long each took. The response names an `end` when
   * gold checks ended the session.
   */
  postUnitVariables(
    unitId: number,
    variables: Record<string, VariableValue>,
    loop?: string,
    timings?: Record<string, AnswerTiming>,
  ): Promise<SubmitUnitResponse | void>;
  /** The coder-level answers, with how long the questions visited since the last post took. */
  postCoderVariables(variables: Record<string, VariableValue>, timings?: Record<string, AnswerTiming>): Promise<void>;
  /** The coder reached an experiment: its condition, drawn by the server (once). */
  assignCondition(name: string): Promise<VariableValue>;
  /** The coder reached an `end` item (`unit`: the unit an end inside a unit loop was reached on), or without one finished the study. */
  endSession(item?: string, unit?: EndUnit): Promise<EndSessionResponse>;
  /** Goes back after finishing, while the server allows it (`reopen`). */
  reopenSession(): Promise<void>;
  /** "Code another set": the next coder set nobody has (409 `no_set_left` when none is left). */
  takeSet(): Promise<TakeSetResponse>;
  /** The coder quits (the session ends, if it hadn't); with `requestDeletion` they ask for their answers to be deleted. */
  quitSession(requestDeletion: boolean): Promise<void>;
  /** How the coder's screen looks now (keys, width class, theme): recorded when it changed. */
  postDisplay?(entry: DisplayEntry): Promise<void>;
}

/** A crowd's continue link and devices (docs/coder-identity.md §4): not offered in previews. */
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
   * An expert coder signed in with another account (sent as `x-use-login`
   * until a request succeeded): the device follows the login to its
   * session. A login never names a crowd's session.
   */
  useLogin?: boolean;
  /**
   * A researcher of the study codes on its crowd link anyway (sent as
   * `x-researcher-codes` until a request succeeded): the session starts,
   * marked as a researcher's.
   */
  researcherCodes?: boolean;
}

/** Required on every coder API request: cross-site forms can't send it (CSRF). */
export const CLIENT_HEADERS = { "x-annotinder": "1" };

function scopeHeaders(scope: { linkSecret?: string }): Record<string, string> {
  const headers: Record<string, string> = {};
  if (scope.linkSecret) headers["x-link-secret"] = scope.linkSecret;
  return headers;
}

/** Talks to a real server implementing the `@annotinder/contracts` endpoint registry over HTTP. */
export class HttpCoderApi implements CoderApi, ContinueApi {
  /** Still to be sent: cleared once a request succeeded, so only one new session is made. */
  private newSession: boolean;
  /** Still to be sent, as `newSession`: the login matters for the request that finds the session. */
  private useLogin: boolean;
  /** Still to be sent, as `newSession`: it starts the session. */
  private researcherCodes: boolean;
  /** The deployment version of the loaded session, sent with every request (`design_changed` after a deploy). */
  private version: number | null = null;

  constructor(private config: HttpCoderApiConfig) {
    this.newSession = config.newSession ?? false;
    this.useLogin = config.useLogin ?? false;
    this.researcherCodes = config.researcherCodes ?? false;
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

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.config.baseUrl}${path}`, {
      ...init,
      credentials: "same-origin",
      headers: this.headers(),
    });
    if (!res.ok) throw await toError(res, path);
    this.newSession = false;
    this.useLogin = false;
    this.researcherCodes = false;
    if (res.status === 204) return undefined as T;
    return res.json() as Promise<T>;
  }

  async getSession(): Promise<SessionResponse> {
    const session = await this.request<SessionResponse>(coderEndpoints.getSession.path);
    this.version = session.version;
    return session;
  }

  async getNextUnits(loop: string, count = 1): Promise<CoderUnitResponse[]> {
    const query = new URLSearchParams({ count: String(count) });
    const path = coderEndpoints.getNextUnits.path.replace(":loop", encodeURIComponent(loop));
    return (await this.request<NextUnitsResponse>(`${path}?${query}`)).units;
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
  ): Promise<SubmitUnitResponse> {
    return this.request(coderEndpoints.postUnitVariables.path, {
      method: "POST",
      body: JSON.stringify({ unitId, loop, variables, timings }),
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
    return this.request(coderEndpoints.endSession.path, { method: "POST", body: JSON.stringify({ item, unit }) });
  }

  async takeSet(): Promise<TakeSetResponse> {
    return this.request(coderEndpoints.takeSet.path, { method: "POST" });
  }

  async reopenSession(): Promise<void> {
    await this.request(coderEndpoints.reopenSession.path, { method: "POST" });
  }

  async quitSession(requestDeletion: boolean): Promise<void> {
    await this.request(coderEndpoints.quitSession.path, { method: "POST", body: JSON.stringify({ requestDeletion }) });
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
