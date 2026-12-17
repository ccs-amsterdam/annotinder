import {
  researcherEndpoints,
  unitFilterParam,
  type AssignmentsImport,
  type DivideUnits,
  type DivideUnitsResult,
  type UnitFilter,
  type AccountActivityPage,
  type ApiKeyListed,
  type LogPageQuery,
  type StudyHistory,
  type StudyCopy,
  type StudyCreate,
  type StudyWrite,
  type LogoutResponse,
  type ExampleSummary,
  type StudyFromExample,
  type RecipeInput,
  type StudyResponse,
  type StudyUser,
  type StudyUserResponse,
  type DeleteCoders,
  type ResetAnnotations,
  type DeleteCodersResponse,
  type DesignVersionMeta,
  type DesignVersion,
  type DesignWrite,
  type UnitMeta,
  type UnitField,
  type UnitPage,
  type UnitResponse,
  type UnitsCreateBody,
  type SetGroupResponse,
  type CodersUpdate,
  type DistributionResponse,
  type DistributionWrite,
  type SetGroupWrite,
  type CoderDeletion,
  type CoderDeletionsQuery,
  type DeletionSearchResponse,
  type SearchListQuery,
  type SessionsQuery,
  type Device,
  type ResultsAgreement,
  type ResultsAnswers,
  type ResultsCoders,
  type CoderUnits,
  type CoderUnitsAssign,
  type ResultsExport,
  type ResultsUnit,
  type ResultsUnits,
  type CoderProgress,
  type CoderList,
  type ClaimLink,
  type CoderPatch,
  type CoderResponse,
  type CodersCreate,
  type CodersCreated,
  type LinkResponse,
  type RecruiterPage,
  type PreviewSession,
  type DeploymentPlan,
  type DeploymentResponse,
  type DeploymentStatus,
  type DeploymentVersion,
  type ClientVersion,
  type DeploymentWrite,
  type PendingChanges,
  type StudyOverview,
  type MeResponse,
  type ApiKeyResponse,
  type ApiKeyCreated,
  type LoginSession,
  type Connection,
  type EndedSessions,
  type ApiKeyWrite,
  type ApiKeyEdit,
  type StudyKeySettings,
  type StudyKeySettingsWrite,
  type OAuthApprove,
  type OAuthRedirect,
  type OAuthRequestInfo,
  type StudyKey,
  type AnnotationPage,
  type UnitVersionPage,
  type UnitVersionsQuery,
  type AnnotationsQuery,
  type AuthOptions,
  type AccountDeletion,
  type StudyPage,
} from "@annotinder/contracts";

/**
 * A failed researcher API request, with its HTTP status (401: not logged in,
 * 404: no such study or no role in it, 403: a role too low for this).
 */
export class ResearcherApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** The parsed JSON error body (`{ error, code?, ... }`), if there was one. */
    readonly body?: unknown,
  ) {
    super(message);
  }

  /**
   * The server's message (`error` of the body), else the whole message. An
   * internal error (500) comes with the request's id, to report it with.
   */
  get reason(): string {
    const { error, requestId } = (this.body ?? {}) as { error?: unknown; requestId?: unknown };
    if (typeof error !== "string") return this.message;
    return this.status === 500 && typeof requestId === "string" ? `${error} (request id ${requestId})` : error;
  }

  /** The machine-readable `code` of the error body, e.g. `design_conflict`. */
  get code(): string | undefined {
    const code = (this.body as { code?: unknown } | undefined)?.code;
    return typeof code === "string" ? code : undefined;
  }

  /**
   * A sensitive action that needs the researcher to sign in again: for want
   * of a recent login, or (as the study asks) of a login with a second factor.
   */
  get stepUp(): StepUpNeed | null {
    if (this.code === "step_up_required") return "recent";
    if (this.code === "second_factor_required") return "secondFactor";
    return null;
  }
}

/** Why a sensitive action needs signing in again (`ResearcherApiError.stepUp`). */
/** Which page of units `listUnitPage` reads. */
export interface UnitPageQuery {
  offset: number;
  limit: number;
  column?: string;
  set?: string;
  filter?: UnitFilter;
  /** The removed units instead (not with `column`). */
  removed?: boolean;
}

export type StepUpNeed = "recent" | "secondFactor";

/** A page of a list (contracts paging.ts): the items under `K`; `next` is the `after` of the next page. */
export type ListPage<K extends string, T> = { [P in K]: T[] } & { next?: number };

/** The query string of a list's page; what is left out or empty isn't sent. */
export function queryString(query: object): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query))
    if (value !== undefined && value !== "") params.set(name, String(value));
  return params.size > 0 ? `?${params}` : "";
}

/** An error as the user reads it: the server's message for a failed request. */
export const errorText = (err: unknown): string =>
  err instanceof ResearcherApiError ? err.reason : err instanceof Error ? err.message : String(err);

export interface LoginUrlOptions {
  stepUp?: boolean;
  /** Log in at the provider again, whatever session the browser has there (after setting up a second factor). */
  fresh?: boolean;
  previous?: boolean;
  link?: boolean;
}

/**
 * Client-side abstraction over the study-management ("admin") side of the API
 * (docs/client.md §7) -- distinct from `CoderApi` (api/httpCoderApi.ts),
 * which is the coder-facing, annotation-time interface.
 *
 * Supports listing, creating, and selecting studies. Per-study resources (design versions,
 * units, set groups, coders) are accessed via a study-scoped client created by
 * calling `client.forStudy(studyId)`.
 */
export interface ResearcherApi {
  readonly studyId?: number;
  forStudy(studyId: number): ResearcherApi;

  /** How researchers can sign in on this server (no authentication needed). */
  getAuthOptions(): Promise<AuthOptions>;
  /**
   * Ends the login session (session cookie). Returns where the browser goes
   * to end the login provider's session too, or null (contracts `LogoutResponse`).
   */
  logout(): Promise<string | null>;
  /**
   * Where the browser goes to log in; it comes back to `returnTo` (a path on
   * this origin). `stepUp`: a login for a sensitive action: the provider
   * authenticates the user again (docs/security.md "Step-up"). While the server moves to
   * another login provider (docs/accounts.md "Changing providers"):
   * `previous`, log in with the old one; `link`, add a login at the new
   * one to the logged-in account.
   */
  loginUrl(returnTo: string, options?: LoginUrlOptions): string;
  /** Who the client is authenticated as. */
  getMe(): Promise<MeResponse>;
  /** The user's connections (docs/coder-identity.md §5): name and address where they may see them, and their own tags. */
  listConnections(): Promise<Connection[]>;
  /** Replaces the user's own tags on a connection; returns them as saved. */
  putConnectionTags(userId: number, tags: string[]): Promise<string[]>;
  /** The browsers the user is logged in on (`current`: this one). */
  listLoginSessions(): Promise<LoginSession[]>;
  /** Ends another of the user's sessions, and its login at the provider. */
  endLoginSession(id: number): Promise<void>;
  /** Ends all the user's sessions but this one; returns how many. */
  endOtherLoginSessions(): Promise<number>;
  /** The user's recent account activity (their security log), newest first; `before`: older than that entry. */
  listAccountActivity(query?: LogPageQuery): Promise<AccountActivityPage>;
  /** The user's keys, with their activity of the last days. */
  listApiKeys(): Promise<ApiKeyListed[]>;
  /** A new API key: `key` is returned only this once. Sensitive. */
  createApiKey(body: ApiKeyWrite): Promise<ApiKeyCreated>;
  /** A key's scopes and studies; giving an API key more is sensitive, an MCP key only loses them. */
  editApiKey(id: number, body: ApiKeyEdit): Promise<ApiKeyResponse>;
  revokeApiKey(id: number): Promise<ApiKeyResponse>;
  /** The consent page: an OAuth client's authorization request: an AI assistant's or the R or Python package's (docs/api/mcp.md). */
  getOAuthRequest(id: string): Promise<OAuthRequestInfo>;
  /** Allows the application: it gets an MCP key with these scopes and studies. Sensitive. */
  approveOAuthRequest(id: string, body: OAuthApprove): Promise<OAuthRedirect>;
  denyOAuthRequest(id: string): Promise<OAuthRedirect>;
  /** What deleting one's account would delete, and what keeps it from being deleted. */
  getAccountDeletion(): Promise<AccountDeletion>;
  /** Deletes one's account for good and logs out; `confirm` is its email address. Sensitive. */
  deleteAccount(confirm: string): Promise<void>;

  /** Every study the researcher reaches, newest first. */
  listStudies(): Promise<StudyResponse[]>;
  /** A page of the studies `q` finds (by name, or a number by id), newest first. */
  listStudyPage(query: SearchListQuery): Promise<ListPage<"studies", StudyResponse>>;
  getStudy(id?: number): Promise<StudyResponse | null>;
  createStudy(body: StudyCreate): Promise<StudyResponse>;
  /** The example studies AnnoTinder ships (docs/examples.md). */
  listExamples(): Promise<ExampleSummary[]>;
  /** A new study from an example: units, a deployed design version, a link and example answers. */
  createStudyFromExample(body: StudyFromExample): Promise<StudyResponse>;
  /** A new study from a recipe (a design file, contracts `recipe.ts`): units, their columns with a role, a design (a draft unless `publish`; deploying makes its links). */
  createStudyFromRecipe(body: RecipeInput): Promise<StudyResponse>;
  /** A new study with a study's latest design and/or its draft units (`POST /study/:id/copy`). */
  copyStudy(id: number, body: StudyCopy): Promise<StudyResponse>;
  /** The study export (coders and answers included), with its file name. Sensitive: may ask for a step-up login. */
  exportStudy(): Promise<{ file: string; bytes: Blob }>;
  /** A new study from a study export's bytes; `coders: false` leaves out coders and their answers. */
  importStudy(bytes: Uint8Array, options?: { name?: string; coders?: boolean }): Promise<StudyResponse>;
  updateStudy(id: number, body: StudyWrite): Promise<StudyResponse>;
  /** Deletes a study with all its data for good; `confirm` is its name. Sensitive. */
  deleteStudy(id: number, confirm: string): Promise<void>;
  getStudyUsers(id: number): Promise<StudyUserResponse[]>;
  putStudyUsers(id: number, users: StudyUser[]): Promise<void>;
  /** ADMIN: the active keys that reach the study (scripts, AI assistants). */
  listStudyKeys(id: number): Promise<StudyKey[]>;
  /** The study's history: who changed what, newest first; `before`: older than that entry. */
  getStudyHistory(query?: LogPageQuery): Promise<StudyHistory>;
  /** ADMIN: what API keys may do in the study, and its AI policy for MCP keys. */
  getStudyKeySettings(id: number): Promise<StudyKeySettings>;
  putStudyKeySettings(id: number, body: StudyKeySettingsWrite): Promise<StudyKeySettings>;

  listDesignVersions(): Promise<DesignVersionMeta[]>;
  getDesignVersion(id: number): Promise<DesignVersion>;
  createDesignVersion(body: DesignWrite): Promise<DesignVersion>;
  updateDesignVersion(id: number, body: DesignWrite): Promise<DesignVersion>;
  deleteDesignVersion(id: number): Promise<void>;

  /** The draft's units, or (`removed`) the removed ones. */
  listUnits(removed?: boolean): Promise<UnitMeta[]>;
  /** The study's unit fields (set by the first upload); empty without units. */
  getUnitFields(): Promise<UnitField[]>;
  putUnitFields(fields: UnitField[]): Promise<UnitField[]>;
  /** A page of units with data: all units, or one set's (a value of a column with a role) in its order. */
  /** A page of the units: all, or one set's (`column`, `set`); with `filter`, those whose columns meet it. */
  listUnitPage(query: UnitPageQuery): Promise<UnitPage>;
  getUnit(id: number): Promise<UnitResponse>;
  createUnits(body: UnitsCreateBody): Promise<UnitResponse[]>;
  /** Deletes a unit, or removes it if coded or deployed. */
  deleteUnit(id: number): Promise<void>;
  /** Puts removed units back in the draft. */
  restoreUnits(ids: number[]): Promise<UnitResponse[]>;

  /** The set columns (coder_set, part_set, test_set, and a crowd's group sets), each with its sets. */
  listSetGroups(live?: boolean): Promise<SetGroupResponse[]>;
  /** Makes or replaces a column with a role. */
  putSetGroup(group: string, body: SetGroupWrite): Promise<SetGroupResponse>;
  /** Makes or replaces a set column from a unit field (each value a set); 400 `unknown_coders` for coders the study doesn't have. */
  putSetGroupFromColumn(group: string, column: string): Promise<SetGroupResponse>;
  /** How coders get units: the draft, and what is deployed. */
  getDistribution(): Promise<DistributionResponse>;
  /** Sets the draft of which units coders get (deploying applies it); 400 for a way of another kind of study. */
  putDistribution(body: DistributionWrite): Promise<void>;
  /** Refused (409) while the design uses the column. */
  deleteSetGroup(group: string): Promise<void>;
  /** Divides units over a column's sets, or the coders of `coder_set` (contracts divideUnits.ts). */
  divideUnits(group: string, body: DivideUnits): Promise<DivideUnitsResult>;

  /**
   * The study's coders by id, with their pseudo-IDs and units, and the units in no
   * coder's set; `details`: also their names, email addresses and participant ids (403 for who may not see them).
   */
  listCoders(options?: { details?: boolean }): Promise<CoderList>;
  /** Makes coders by email address; refused as a whole when an address is taken. */
  createCoders(body: CodersCreate): Promise<CodersCreated>;
  /** For these coders: how they get units, and whether they are blocked. Applies at once. */
  updateCoders(body: CodersUpdate): Promise<CodersCreated>;
  /** Adds units to coders or takes uncoded units away, in the draft's coder set, all or nothing (409 when a change doesn't fit). */
  assignCoderUnits(body: CoderUnitsAssign): Promise<void>;
  /** "Import assignments": replaces the draft's coder set (400 `unknown_coders` for addresses without a coder). */
  importAssignments(body: AssignmentsImport): Promise<void>;
  /** Changes a coder's name, email address or pseudoId, by id. */
  updateCoder(coder: string, body: CoderPatch): Promise<CoderResponse>;
  /** A new claim link for a team's coder not linked to an account; their earlier one stops working. */
  makeClaimLink(coder: string): Promise<ClaimLink>;
  /** A page of the coder sessions with their progress, newest first; `q` finds them by their coder (contracts `SessionsQuery`). */
  listSessions(query?: SessionsQuery): Promise<ListPage<"sessions", CoderProgress>>;
  /** Every session whose coder asks to delete their answers (also those to delete later). */
  listDeletionRequests(): Promise<CoderProgress[]>;
  /** Deletes sessions and all their answers for good, by session id or coder id; by coder id the coder too (ADMIN). */
  deleteCoders(select: DeleteCoders): Promise<DeleteCodersResponse>;
  /** Deletes later: the coder's deletion request stays, but is no longer brought up (ADMIN). */
  postponeDeletion(sessionId: number): Promise<void>;
  /** A page of the study's deletion log, newest first. */
  listCoderDeletions(query?: CoderDeletionsQuery): Promise<ListPage<"deletions", CoderDeletion>>;
  /** Which of these participant ids the deletion log has (by the id kept, or its hash), and when. */
  searchCoderDeletions(participantIds: string[]): Promise<DeletionSearchResponse>;
  /** The links (made from the deployed design version), active ones first. */
  listLinks(): Promise<LinkResponse[]>;
  /** A link's access settings: label, login, emails, max uses. */
  /** No new coders from this link; coders who started keep working. */
  revokeLink(id: number): Promise<LinkResponse>;
  /** A revoked link takes new coders again. */
  reopenLink(id: number): Promise<LinkResponse>;
  /** A new secret: the old link stops working. */
  renewLinkSecret(id: number): Promise<LinkResponse>;
  /** The study's recruiter page (its secret); null when it has none. */
  getRecruiterPage(): Promise<RecruiterPage | null>;
  /** Makes the recruiter page (a crowd's study); one that exists stays. */
  createRecruiterPage(): Promise<RecruiterPage>;
  /** A new secret for the recruiter page: the old address stops working. */
  renewRecruiterSecret(): Promise<RecruiterPage>;
  /** Turns the recruiter page off. */
  deleteRecruiterPage(): Promise<void>;

  /** Counts and activity for the study's overview page. */
  getOverview(): Promise<StudyOverview>;
  /**
   * The study's live updates (`GET /study/:studyId/events`): the open
   * Server-Sent Events stream, read until `signal` aborts (admin/studyEvents.ts).
   */
  openStudyEvents(signal: AbortSignal): Promise<Response>;
  /** Presence: the researcher is at work on this page of the study, in this browser tab (admin/presence.ts). */
  reportPresence(tab: string, page: StudyPage): Promise<void>;
  /** Presence: the tab left the study's pages; sent with `keepalive`, so it also goes while the page closes. */
  leavePresence(tab: string): Promise<void>;

  /** The live design version (what coders get); null if nothing was deployed yet. */
  getDeployment(): Promise<DeploymentResponse | null>;
  /** Deploys a design version: coders switch to it, and it becomes read only. */
  putDeployment(body: DeploymentWrite): Promise<DeploymentResponse>;
  /** What deploying this would do, without doing it: its errors and warnings. */
  checkDeployment(body: DeploymentWrite): Promise<DeploymentPlan>;
  getPendingChanges(): Promise<PendingChanges>;
  listDeploymentVersions(): Promise<DeploymentVersion[]>;
  /** The server's (and its client's) release and commit (`GET /health`): what a design file exported now records. */
  getServerVersion(): Promise<ClientVersion>;
  /** Progress of the live study, per loop and set. */
  getDeploymentStatus(): Promise<DeploymentStatus>;
  /** Retires live answers, so units are coded again (ADMIN). */
  resetAnnotations(body: ResetAnnotations): Promise<{ retired: number }>;

  /** A preview session of the latest design version, run in memory. */
  createPreview(): Promise<PreviewSession>;

  /** One page of annotations; pass `next` as `after` for the following page. */
  listAnnotations(query?: AnnotationsQuery): Promise<AnnotationPage>;
  /** Units as coders saw them, a page at a time. */
  listUnitVersions(query?: UnitVersionsQuery): Promise<UnitVersionPage>;
  /** The devices coders used, for the export. */
  listDevices(): Promise<Device[]>;
  getResultsAnswers(): Promise<ResultsAnswers>;
  getResultsAgreement(): Promise<ResultsAgreement>;
  listResultUnits(): Promise<ResultsUnits>;
  getResultUnit(unitId: number): Promise<ResultsUnit>;
  listResultCoders(): Promise<ResultsCoders>;
  /** Per coder id, the units they were shown or answered. */
  listCoderUnits(): Promise<CoderUnits>;
  /** A link to the study's raw export (written now, or reused if nothing changed). */
  exportResults(): Promise<ResultsExport>;
  /** The file behind an export link. */
  downloadExport(url: string): Promise<Uint8Array>;
}

export interface HttpResearcherApiConfig {
  /** Base URL of the server, e.g. "http://localhost:8787". */
  baseUrl: string;
  /**
   * A researcher's API key (`authorization: Bearer`). Without one, the
   * session cookie from logging in is used: the server must then be on the
   * client's origin (baseUrl "").
   */
  apiKey?: string;
  /** Development auth headers instead of a key; only accepted by a server in development mode (AUTH_DEV_MODE=1). */
  devRole?: "ADMIN" | "WRITE" | "READ";
  devEmail?: string;
  /** Optional study ID to scope per-study requests (design versions, units, etc.). */
  studyId?: number;
}

/** Talks to a real server implementing the `@annotinder/contracts` admin endpoints over HTTP. */
/** Query parameters from an object: a list as the parameter repeated (`?units=a&units=b`), undefined left out. */
function queryParams(query: Record<string, unknown>): URLSearchParams {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query))
    if (Array.isArray(value)) for (const v of value) params.append(name, String(v));
    else if (value !== undefined) params.set(name, String(value));
  return params;
}

/** A page's query string (`before`, `limit`); "" without either. */
function pageQuery({ before, limit }: LogPageQuery): string {
  const params = new URLSearchParams();
  if (before !== undefined) params.set("before", String(before));
  if (limit !== undefined) params.set("limit", String(limit));
  return params.size > 0 ? `?${params}` : "";
}

/** Who is told when the login session ended, or a step-up is needed. */
type Listeners = { loginEnded: Set<() => void>; stepUpRequired: Set<(need: StepUpNeed) => void> };

export class HttpResearcherApi implements ResearcherApi {
  constructor(
    private config: HttpResearcherApiConfig,
    /** Told when the login session ended, or a step-up is needed: shared with the clients made from this one (`forStudy`). */
    private listeners: Listeners = { loginEnded: new Set(), stepUpRequired: new Set() },
  ) {}

  get studyId(): number | undefined {
    return this.config.studyId;
  }

  forStudy(studyId: number): ResearcherApi {
    return new HttpResearcherApi({ ...this.config, studyId }, this.listeners);
  }

  /**
   * Calls `listener` whenever the server refuses a request with the session
   * cookie (401): the login session ended. Returns how to stop.
   */
  onLoginEnded(listener: () => void): () => void {
    this.listeners.loginEnded.add(listener);
    return () => this.listeners.loginEnded.delete(listener);
  }

  /**
   * Calls `listener` whenever the server refuses a sensitive action for want
   * of a recent login, or of a second factor (`ResearcherApiError.stepUp`):
   * the UI offers to sign in again (`loginUrl` with `stepUp`). Returns how
   * to stop.
   */
  onStepUpRequired(listener: (need: StepUpNeed) => void): () => void {
    this.listeners.stepUpRequired.add(listener);
    return () => this.listeners.stepUpRequired.delete(listener);
  }

  /** The user is at work in the client: their login session goes on (docs/security.md "The session"). */
  async reportActivity(): Promise<void> {
    await this.request(researcherEndpoints.reportActivity.path, { method: "POST" });
  }

  private requireStudyId(): number {
    if (this.config.studyId === undefined) {
      throw new Error("ResearcherApi must be scoped to a studyId (e.g. client.forStudy(id)) to access study resources");
    }
    return this.config.studyId;
  }

  private headers(): Record<string, string> {
    // `x-annotinder` lets the server accept the session cookie (against CSRF).
    const headers: Record<string, string> = { "content-type": "application/json", "x-annotinder": "1" };
    if (this.config.apiKey) {
      headers.authorization = `Bearer ${this.config.apiKey}`;
    } else if (this.config.devRole) {
      headers["x-dev-role"] = this.config.devRole;
      if (this.config.devEmail) headers["x-dev-email"] = this.config.devEmail;
    }
    return headers;
  }

  /** Any endpoint of the server (e.g. the admin API, `serverApi.ts`), with this client's authentication. */
  call<T>(method: string, path: string, body?: unknown): Promise<T> {
    return this.request(path, { method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  }

  /**
   * A whole list (contracts paging.ts): the items under `key` of every page,
   * following `next` until the server has no more.
   */
  private async listAll<T>(path: string, key: string): Promise<T[]> {
    const items: T[] = [];
    const joiner = path.includes("?") ? "&" : "?";
    for (let after: number | undefined; ;) {
      const page = await this.request<Record<string, unknown>>(
        after === undefined ? path : `${path}${joiner}after=${after}`,
      );
      items.push(...((page[key] as T[] | undefined) ?? []));
      if (typeof page.next !== "number") return items;
      after = page.next;
    }
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.send(path, init);
    if (res.status === 204) return undefined as T;
    return res.json() as Promise<T>;
  }

  /** A request whose response is ok (else a `ResearcherApiError`), with this client's authentication; `contentType` of the body. */
  private async send(path: string, init?: RequestInit, contentType?: string): Promise<Response> {
    const res = await fetch(`${this.config.baseUrl}${path}`, {
      ...init,
      headers: { ...this.headers(), ...(contentType ? { "content-type": contentType } : {}) },
      credentials: "same-origin",
    });
    if (!res.ok) {
      const body = await res.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        parsed = undefined;
      }
      const error = new ResearcherApiError(res.status, `Request to ${path} failed (${res.status}): ${body}`, parsed);
      if (res.status === 401 && !this.config.apiKey && !this.config.devRole)
        for (const listener of this.listeners.loginEnded) listener();
      // A sensitive action needs a recent login, or one with a second factor
      const need = error.stepUp;
      if (need && !this.config.devRole) for (const listener of this.listeners.stepUpRequired) listener(need);
      throw error;
    }
    return res;
  }

  async getAuthOptions(): Promise<AuthOptions> {
    return this.request(researcherEndpoints.getAuthOptions.path);
  }

  async logout(): Promise<string | null> {
    const { redirect } = await this.request<LogoutResponse>(researcherEndpoints.logout.path, { method: "POST" });
    return redirect;
  }

  loginUrl(returnTo: string, options: LoginUrlOptions = {}): string {
    const extra = `${options.stepUp ? "&stepUp=1" : ""}${options.fresh ? "&fresh=1" : ""}${options.previous ? "&provider=previous" : ""}${options.link ? "&link=1" : ""}`;
    return `${this.config.baseUrl}/auth/login?returnTo=${encodeURIComponent(returnTo)}${extra}`;
  }

  async getMe(): Promise<MeResponse> {
    return this.request(researcherEndpoints.getMe.path);
  }

  async listConnections(): Promise<Connection[]> {
    return this.request(researcherEndpoints.listConnections.path);
  }

  async putConnectionTags(userId: number, tags: string[]): Promise<string[]> {
    const path = researcherEndpoints.putConnectionTags.path.replace(":userId", String(userId));
    const saved = await this.request<{ tags: string[] }>(path, { method: "PUT", body: JSON.stringify({ tags }) });
    return saved.tags;
  }

  async listLoginSessions(): Promise<LoginSession[]> {
    return this.request(researcherEndpoints.listLoginSessions.path);
  }

  async endLoginSession(id: number): Promise<void> {
    await this.request(researcherEndpoints.endLoginSession.path.replace(":id", String(id)), { method: "DELETE" });
  }

  async endOtherLoginSessions(): Promise<number> {
    const { ended } = await this.request<EndedSessions>(researcherEndpoints.endOtherLoginSessions.path, {
      method: "POST",
    });
    return ended;
  }

  async listAccountActivity(query: LogPageQuery = {}): Promise<AccountActivityPage> {
    return this.request(`${researcherEndpoints.listAccountActivity.path}${pageQuery(query)}`);
  }

  async listApiKeys(): Promise<ApiKeyListed[]> {
    return this.request(researcherEndpoints.listApiKeys.path);
  }

  async createApiKey(body: ApiKeyWrite): Promise<ApiKeyCreated> {
    return this.request(researcherEndpoints.createApiKey.path, { method: "POST", body: JSON.stringify(body) });
  }

  async editApiKey(id: number, body: ApiKeyEdit): Promise<ApiKeyResponse> {
    return this.request(researcherEndpoints.editApiKey.path.replace(":id", String(id)), {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  }

  async revokeApiKey(id: number): Promise<ApiKeyResponse> {
    return this.request(researcherEndpoints.revokeApiKey.path.replace(":id", String(id)), { method: "POST" });
  }

  async getOAuthRequest(id: string): Promise<OAuthRequestInfo> {
    return this.request(researcherEndpoints.getOAuthRequest.path.replace(":id", encodeURIComponent(id)));
  }

  async approveOAuthRequest(id: string, body: OAuthApprove): Promise<OAuthRedirect> {
    return this.request(researcherEndpoints.approveOAuthRequest.path.replace(":id", encodeURIComponent(id)), {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  async denyOAuthRequest(id: string): Promise<OAuthRedirect> {
    return this.request(researcherEndpoints.denyOAuthRequest.path.replace(":id", encodeURIComponent(id)), {
      method: "POST",
    });
  }

  async getAccountDeletion(): Promise<AccountDeletion> {
    return this.request(researcherEndpoints.getAccountDeletion.path);
  }

  async deleteAccount(confirm: string): Promise<void> {
    await this.request(researcherEndpoints.deleteAccount.path, { method: "DELETE", body: JSON.stringify({ confirm }) });
  }

  async listAnnotations(query: AnnotationsQuery = {}): Promise<AnnotationPage> {
    const params = queryParams(query);
    const path = researcherEndpoints.listAnnotations.path.replace(":studyId", String(this.requireStudyId()));
    return this.request(params.size ? `${path}?${params}` : path);
  }

  async listDevices(): Promise<Device[]> {
    return this.listAll(this.studyPath(researcherEndpoints.listDevices.path), "devices");
  }

  async getResultsAnswers(): Promise<ResultsAnswers> {
    return this.request(this.studyPath(researcherEndpoints.getResultsAnswers.path));
  }

  async getResultsAgreement(): Promise<ResultsAgreement> {
    return this.request(this.studyPath(researcherEndpoints.getResultsAgreement.path));
  }

  async listResultUnits(): Promise<ResultsUnits> {
    return this.request(this.studyPath(researcherEndpoints.listResultUnits.path));
  }

  async getResultUnit(unitId: number): Promise<ResultsUnit> {
    return this.request(this.studyPath(researcherEndpoints.getResultUnit.path).replace(":unitId", String(unitId)));
  }

  async listCoderUnits(): Promise<CoderUnits> {
    return this.request(this.studyPath(researcherEndpoints.listCoderUnits.path));
  }

  async listResultCoders(): Promise<ResultsCoders> {
    return this.request(this.studyPath(researcherEndpoints.listResultCoders.path));
  }

  async exportResults(): Promise<ResultsExport> {
    return this.request(this.studyPath(researcherEndpoints.exportResults.path), { method: "POST" });
  }

  async downloadExport(url: string): Promise<Uint8Array> {
    // The link is the key: no login headers (it may point to a storage service)
    const res = await fetch(url);
    if (!res.ok) throw new ResearcherApiError(res.status, `The download failed (${res.status})`, undefined);
    return new Uint8Array(await res.arrayBuffer());
  }

  async listUnitVersions(query: UnitVersionsQuery = {}): Promise<UnitVersionPage> {
    const params = queryParams(query);
    const path = researcherEndpoints.listUnitVersions.path.replace(":studyId", String(this.requireStudyId()));
    return this.request(params.size ? `${path}?${params}` : path);
  }

  async listStudies(): Promise<StudyResponse[]> {
    return this.listAll(researcherEndpoints.listStudies.path, "studies");
  }

  async listStudyPage(query: SearchListQuery): Promise<ListPage<"studies", StudyResponse>> {
    return this.request(`${researcherEndpoints.listStudies.path}${queryString(query)}`);
  }

  async getStudy(id?: number): Promise<StudyResponse | null> {
    const targetId = id ?? this.config.studyId;
    if (targetId === undefined) {
      const studies = await this.listStudies();
      return studies[0] ?? null;
    }
    try {
      return await this.request<StudyResponse>(researcherEndpoints.getStudy.path.replace(":id", String(targetId)));
    } catch (err) {
      if (err instanceof ResearcherApiError && err.status === 404) return null;
      throw err;
    }
  }

  async createStudy(body: StudyCreate): Promise<StudyResponse> {
    return this.request(researcherEndpoints.createStudy.path, { method: "POST", body: JSON.stringify(body) });
  }

  async listExamples(): Promise<ExampleSummary[]> {
    return this.request(researcherEndpoints.listExamples.path);
  }

  async createStudyFromExample(body: StudyFromExample): Promise<StudyResponse> {
    return this.request(researcherEndpoints.createStudyFromExample.path, {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  async exportStudy(): Promise<{ file: string; bytes: Blob }> {
    const studyId = this.requireStudyId();
    const res = await this.send(researcherEndpoints.exportStudy.path.replace(":id", String(studyId)));
    const file = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "study.annotinder.gz";
    return { file, bytes: await res.blob() };
  }

  async importStudy(bytes: Uint8Array, options: { name?: string; coders?: boolean } = {}): Promise<StudyResponse> {
    const query = new URLSearchParams({
      ...(options.name ? { name: options.name } : {}),
      ...(options.coders === false ? { coders: "false" } : {}),
    });
    const res = await this.send(
      `${researcherEndpoints.importStudy.path}${query.size ? `?${query}` : ""}`,
      { method: "POST", body: bytes as BodyInit },
      "application/octet-stream",
    );
    return res.json() as Promise<StudyResponse>;
  }

  async createStudyFromRecipe(body: RecipeInput): Promise<StudyResponse> {
    return this.request(researcherEndpoints.createStudyFromRecipe.path, { method: "POST", body: JSON.stringify(body) });
  }

  async copyStudy(id: number, body: StudyCopy): Promise<StudyResponse> {
    return this.request(researcherEndpoints.copyStudy.path.replace(":id", String(id)), {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  async updateStudy(id: number, body: StudyWrite): Promise<StudyResponse> {
    return this.request(researcherEndpoints.updateStudy.path.replace(":id", String(id)), {
      method: "PUT",
      body: JSON.stringify(body),
    });
  }

  async deleteStudy(id: number, confirm: string): Promise<void> {
    await this.request(researcherEndpoints.deleteStudy.path.replace(":id", String(id)), {
      method: "DELETE",
      body: JSON.stringify({ confirm }),
    });
  }

  async getStudyUsers(id: number): Promise<StudyUserResponse[]> {
    return this.request(researcherEndpoints.getStudyUsers.path.replace(":id", String(id)));
  }

  async listStudyKeys(id: number): Promise<StudyKey[]> {
    return this.request(researcherEndpoints.listStudyKeys.path.replace(":id", String(id)));
  }

  async getStudyHistory(query: LogPageQuery = {}): Promise<StudyHistory> {
    const path = researcherEndpoints.getStudyHistory.path.replace(":id", String(this.requireStudyId()));
    return this.request(`${path}${pageQuery(query)}`);
  }

  async getStudyKeySettings(id: number): Promise<StudyKeySettings> {
    return this.request(researcherEndpoints.getStudyKeySettings.path.replace(":id", String(id)));
  }

  async putStudyKeySettings(id: number, body: StudyKeySettingsWrite): Promise<StudyKeySettings> {
    return this.request(researcherEndpoints.putStudyKeySettings.path.replace(":id", String(id)), {
      method: "PUT",
      body: JSON.stringify(body),
    });
  }

  async putStudyUsers(id: number, users: StudyUser[]): Promise<void> {
    await this.request(researcherEndpoints.putStudyUsers.path.replace(":id", String(id)), {
      method: "PUT",
      body: JSON.stringify({ users }),
    });
  }

  async listDesignVersions(): Promise<DesignVersionMeta[]> {
    const studyId = this.requireStudyId();
    return this.listAll(researcherEndpoints.listDesignVersions.path.replace(":studyId", String(studyId)), "versions");
  }

  async getDesignVersion(id: number): Promise<DesignVersion> {
    const studyId = this.requireStudyId();
    return this.request(
      researcherEndpoints.getDesignVersion.path.replace(":studyId", String(studyId)).replace(":id", String(id)),
    );
  }

  async createDesignVersion(body: DesignWrite): Promise<DesignVersion> {
    const studyId = this.requireStudyId();
    return this.request(researcherEndpoints.createDesignVersion.path.replace(":studyId", String(studyId)), {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  async updateDesignVersion(id: number, body: DesignWrite): Promise<DesignVersion> {
    const studyId = this.requireStudyId();
    return this.request(
      researcherEndpoints.updateDesignVersion.path.replace(":studyId", String(studyId)).replace(":id", String(id)),
      {
        method: "PUT",
        body: JSON.stringify(body),
      },
    );
  }

  async deleteDesignVersion(id: number): Promise<void> {
    const studyId = this.requireStudyId();
    await this.request(
      researcherEndpoints.deleteDesignVersion.path.replace(":studyId", String(studyId)).replace(":id", String(id)),
      { method: "DELETE" },
    );
  }

  async listUnits(removed = false): Promise<UnitMeta[]> {
    const studyId = this.requireStudyId();
    const path = researcherEndpoints.listUnits.path.replace(":studyId", String(studyId));
    return this.listAll(removed ? `${path}?removed=true` : path, "units");
  }

  async getUnitFields(): Promise<UnitField[]> {
    return this.request(this.studyPath(researcherEndpoints.getUnitFields.path));
  }

  async putUnitFields(fields: UnitField[]): Promise<UnitField[]> {
    return this.request(this.studyPath(researcherEndpoints.putUnitFields.path), {
      method: "PUT",
      body: JSON.stringify({ fields }),
    });
  }

  async listUnitPage(query: UnitPageQuery): Promise<UnitPage> {
    const params = new URLSearchParams({ offset: String(query.offset), limit: String(query.limit) });
    if (query.column && query.set) {
      params.set("column", query.column);
      params.set("set", query.set);
    }
    if (query.filter && query.filter.length > 0) params.set("filter", unitFilterParam(query.filter));
    if (query.removed) params.set("removed", "true");
    return this.request(`${this.studyPath(researcherEndpoints.listUnitPage.path)}?${params}`);
  }

  async getUnit(id: number): Promise<UnitResponse> {
    const studyId = this.requireStudyId();
    return this.request(
      researcherEndpoints.getUnit.path.replace(":studyId", String(studyId)).replace(":id", String(id)),
    );
  }

  async createUnits(body: UnitsCreateBody): Promise<UnitResponse[]> {
    const studyId = this.requireStudyId();
    return this.request(researcherEndpoints.createUnits.path.replace(":studyId", String(studyId)), {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  async deleteUnit(id: number): Promise<void> {
    const studyId = this.requireStudyId();
    await this.request(
      researcherEndpoints.deleteUnit.path.replace(":studyId", String(studyId)).replace(":id", String(id)),
      {
        method: "DELETE",
      },
    );
  }

  async restoreUnits(ids: number[]): Promise<UnitResponse[]> {
    return this.request(this.studyPath(researcherEndpoints.restoreUnits.path), {
      method: "POST",
      body: JSON.stringify({ ids }),
    });
  }

  async listSetGroups(live = false): Promise<SetGroupResponse[]> {
    return this.request(this.studyPath(researcherEndpoints.listSetGroups.path) + (live ? "?live=true" : ""));
  }

  async putSetGroup(group: string, body: SetGroupWrite): Promise<SetGroupResponse> {
    return this.request(
      this.studyPath(researcherEndpoints.putSetGroup.path).replace(":group", encodeURIComponent(group)),
      {
        method: "PUT",
        body: JSON.stringify(body),
      },
    );
  }

  async putSetGroupFromColumn(group: string, column: string): Promise<SetGroupResponse> {
    return this.request(
      this.studyPath(researcherEndpoints.putSetGroupFromColumn.path).replace(":group", encodeURIComponent(group)),
      { method: "POST", body: JSON.stringify({ column }) },
    );
  }

  async divideUnits(group: string, body: DivideUnits): Promise<DivideUnitsResult> {
    return this.request(
      this.studyPath(researcherEndpoints.divideUnits.path).replace(":group", encodeURIComponent(group)),
      { method: "POST", body: JSON.stringify(body) },
    );
  }

  async getDistribution(): Promise<DistributionResponse> {
    return this.request(this.studyPath(researcherEndpoints.getDistribution.path));
  }

  /** Saves the draft distribution. */
  async putDistribution(body: DistributionWrite): Promise<void> {
    await this.request(this.studyPath(researcherEndpoints.putDistribution.path), {
      method: "PUT",
      body: JSON.stringify(body),
    });
  }

  async deleteSetGroup(group: string): Promise<void> {
    await this.request(
      this.studyPath(researcherEndpoints.deleteSetGroup.path).replace(":group", encodeURIComponent(group)),
      { method: "DELETE" },
    );
  }

  /** Every page of the coders; the units without a coder are the same on each, so the first page's. */
  async listCoders({ details = false }: { details?: boolean } = {}): Promise<CoderList> {
    const path = `${this.studyPath(researcherEndpoints.listCoders.path)}?details=${details}`;
    const first = await this.request<CoderList>(path);
    const coders = [...first.coders];
    for (let next = first.next; next !== undefined;) {
      const page = await this.request<CoderList>(`${path}&after=${encodeURIComponent(next)}`);
      coders.push(...page.coders);
      next = page.next;
    }
    return { coders, unassigned: first.unassigned };
  }

  async createCoders(body: CodersCreate): Promise<CodersCreated> {
    return this.request(this.studyPath(researcherEndpoints.createCoders.path), {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  /** How these coders get units, and whether they are blocked; applies at once. */
  async updateCoders(body: CodersUpdate): Promise<CodersCreated> {
    return this.request(this.studyPath(researcherEndpoints.updateCoders.path), {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  async assignCoderUnits(body: CoderUnitsAssign): Promise<void> {
    await this.request(this.studyPath(researcherEndpoints.assignCoderUnits.path), {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  async importAssignments(body: AssignmentsImport): Promise<void> {
    await this.request(this.studyPath(researcherEndpoints.importAssignments.path), {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  async updateCoder(coder: string, body: CoderPatch): Promise<CoderResponse> {
    return this.request(
      this.studyPath(researcherEndpoints.updateCoder.path).replace(":coder", encodeURIComponent(coder)),
      { method: "PATCH", body: JSON.stringify(body) },
    );
  }

  async makeClaimLink(coder: string): Promise<ClaimLink> {
    return this.request(
      this.studyPath(researcherEndpoints.makeClaimLink.path).replace(":coder", encodeURIComponent(coder)),
      { method: "POST" },
    );
  }

  async listSessions(query: SessionsQuery = {}): Promise<ListPage<"sessions", CoderProgress>> {
    return this.request(`${this.studyPath(researcherEndpoints.listSessions.path)}${queryString(query)}`);
  }

  async listDeletionRequests(): Promise<CoderProgress[]> {
    return this.listAll(`${this.studyPath(researcherEndpoints.listSessions.path)}?requested=true`, "sessions");
  }

  async deleteCoders(select: DeleteCoders): Promise<DeleteCodersResponse> {
    const studyId = this.requireStudyId();
    return this.request(researcherEndpoints.deleteCoders.path.replace(":studyId", String(studyId)), {
      method: "POST",
      body: JSON.stringify(select),
    });
  }

  async postponeDeletion(sessionId: number): Promise<void> {
    await this.request(this.studyPath(researcherEndpoints.postponeDeletion.path, sessionId), { method: "POST" });
  }

  async listCoderDeletions(query: CoderDeletionsQuery = {}): Promise<ListPage<"deletions", CoderDeletion>> {
    return this.request(`${this.studyPath(researcherEndpoints.listCoderDeletions.path)}${queryString(query)}`);
  }

  async searchCoderDeletions(participantIds: string[]): Promise<DeletionSearchResponse> {
    return this.request(this.studyPath(researcherEndpoints.searchCoderDeletions.path), {
      method: "POST",
      body: JSON.stringify({ participantIds }),
    });
  }

  private studyPath(path: string, id?: number): string {
    const withStudy = path.replace(":studyId", String(this.requireStudyId()));
    return id === undefined ? withStudy : withStudy.replace(":id", String(id));
  }

  async listLinks(): Promise<LinkResponse[]> {
    return this.listAll(this.studyPath(researcherEndpoints.listLinks.path), "links");
  }

  async revokeLink(id: number): Promise<LinkResponse> {
    return this.request(this.studyPath(researcherEndpoints.revokeLink.path, id), { method: "POST" });
  }

  async reopenLink(id: number): Promise<LinkResponse> {
    return this.request(this.studyPath(researcherEndpoints.reopenLink.path, id), { method: "POST" });
  }

  async renewLinkSecret(id: number): Promise<LinkResponse> {
    return this.request(this.studyPath(researcherEndpoints.renewLinkSecret.path, id), { method: "POST" });
  }

  async getRecruiterPage(): Promise<RecruiterPage | null> {
    return this.request(this.studyPath(researcherEndpoints.getRecruiterPage.path));
  }

  async createRecruiterPage(): Promise<RecruiterPage> {
    return this.request(this.studyPath(researcherEndpoints.createRecruiterPage.path), { method: "POST" });
  }

  async renewRecruiterSecret(): Promise<RecruiterPage> {
    return this.request(this.studyPath(researcherEndpoints.renewRecruiterSecret.path), { method: "POST" });
  }

  async deleteRecruiterPage(): Promise<void> {
    await this.request(this.studyPath(researcherEndpoints.deleteRecruiterPage.path), { method: "DELETE" });
  }

  async getOverview(): Promise<StudyOverview> {
    return this.request(this.studyPath(researcherEndpoints.getOverview.path));
  }

  openStudyEvents(signal: AbortSignal): Promise<Response> {
    return this.send(this.studyPath(researcherEndpoints.studyEvents.path), { signal });
  }

  async reportPresence(tab: string, page: StudyPage): Promise<void> {
    await this.request(this.studyPath(researcherEndpoints.reportPresence.path), {
      method: "POST",
      body: JSON.stringify({ tab, page }),
    });
  }

  async leavePresence(tab: string): Promise<void> {
    await this.request(this.studyPath(researcherEndpoints.leavePresence.path), {
      method: "DELETE",
      body: JSON.stringify({ tab }),
      keepalive: true,
    });
  }

  async getDeploymentStatus(): Promise<DeploymentStatus> {
    return this.request(this.studyPath(researcherEndpoints.getDeploymentStatus.path));
  }

  async resetAnnotations(body: ResetAnnotations): Promise<{ retired: number }> {
    return this.request(this.studyPath(researcherEndpoints.resetAnnotations.path), {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  async getDeployment(): Promise<DeploymentResponse | null> {
    const studyId = this.requireStudyId();
    return this.request(researcherEndpoints.getDeployment.path.replace(":studyId", String(studyId)));
  }

  async getPendingChanges(): Promise<PendingChanges> {
    return this.request(this.studyPath(researcherEndpoints.getPendingChanges.path));
  }

  async getServerVersion(): Promise<ClientVersion> {
    const { release, commit } = await this.request<ClientVersion>("/health");
    return { release, commit };
  }

  async listDeploymentVersions(): Promise<DeploymentVersion[]> {
    return this.request(this.studyPath(researcherEndpoints.listDeploymentVersions.path));
  }

  async putDeployment(body: DeploymentWrite): Promise<DeploymentResponse> {
    const studyId = this.requireStudyId();
    return this.request(researcherEndpoints.putDeployment.path.replace(":studyId", String(studyId)), {
      method: "PUT",
      body: JSON.stringify(body),
    });
  }

  async checkDeployment(body: DeploymentWrite): Promise<DeploymentPlan> {
    return this.request(this.studyPath(researcherEndpoints.checkDeployment.path), {
      method: "POST",
      body: JSON.stringify(body),
    });
  }

  async createPreview(): Promise<PreviewSession> {
    const studyId = this.requireStudyId();
    return this.request(researcherEndpoints.createPreview.path.replace(":studyId", String(studyId)), {
      method: "POST",
    });
  }
}
