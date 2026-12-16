import { createHmac } from "node:crypto";
import { sameText } from "../shared/crypto.js";
import {
  coderGroups,
  own,
  type DeletionRequest,
  type SessionDevice,
  type SessionEnd,
  type VariableValue,
} from "@annotinder/contracts";
import { HttpError } from "../shared/http.js";
import { abandonedBefore, type DrawnCoder, type GroupedCoder, type Store } from "./store.js";
import { previewSessionValues } from "./sessionValues.js";
import type {
  Coder,
  Coding,
  Lease,
  CoderValue,
  CoderAssignments,
  CoderValuesWrite,
  Finished,
  FinishedRequest,
  AnnotationWrite,
  ResolveCoderRequest,
  ResolvedCoder,
  ContinuedSession,
  StopAnswer,
} from "./types.js";

// Researcher previews (`<publicId>.preview`, contracts PreviewSessionSchema):
// the latest design and the real units come from the database, but coders
// and answers stay here, in memory. Nothing a preview does is stored, and it
// is gone when the server forgets the deployment.

/** A preview token (the link secret of a preview): `preview.<studyId>.<expiresAtMs>.<HMAC>`. */
export function previewToken(secret: string, studyId: number, expiresAt: number): string {
  return `preview.${studyId}.${expiresAt}.${sign(secret, studyId, expiresAt)}`;
}

/** Whether a preview token is this study's, signed by this server and not expired. */
export function verifyPreviewToken(secret: string, studyId: number, token: string, now: number): boolean {
  const match = /^preview\.(\d+)\.(\d+)\.([0-9a-f]{64})$/.exec(token);
  if (!match || Number(match[1]) !== studyId || Number(match[2]) <= now) return false;
  return sameText(sign(secret, studyId, Number(match[2])), match[3]);
}

function sign(secret: string, studyId: number, expiresAt: number): string {
  return createHmac("sha256", secret).update(`preview.${studyId}.${expiresAt}`).digest("hex");
}

export class PreviewStore implements Store {
  private coders = new Map<number, Coder>();
  /** Device keys -> session id: a device's preview session (a new one on "start over"). */
  private devices = new Map<string, number>();
  /** `<unitId>/<sessionId>` -> the coder's answers, whether any is the coder's own (not drawn), and when they were first written. */
  private annotations = new Map<
    string,
    {
      unitId: number;
      sessionId: number;
      variables: Record<string, VariableValue>;
      answered: boolean;
      created: Date;
      updated: Date;
    }
  >();
  /** Coder-level answers, per coder. */
  private values = new Map<number, Record<string, CoderValue>>();

  constructor(
    private db: Store,
    /** What preview tokens are signed with. */
    private secret: string,
    private studyId: number,
    private now: () => number = () => Date.now(),
  ) {}

  getDeployment: Store["getDeployment"] = () => this.db.getDeployment();
  getUnits: Store["getUnits"] = (ids, live) => this.db.getUnits(ids, live);
  /** A coder with a set of their own, previewed, is one of the study's: who they are comes from the database (else a preview has no coder). */
  sessionIdentity: Store["sessionIdentity"] = (coder) => this.db.sessionIdentity(coder);

  async listCoders(): Promise<Coder[]> {
    return [...this.coders.values()];
  }

  async resolveCoder(request: ResolveCoderRequest): Promise<ResolvedCoder> {
    const knownId = request.newSession ? undefined : this.devices.get(request.coderKey);
    const known = knownId === undefined ? undefined : this.coders.get(knownId);
    // A copy, as from a database: changes go through the store.
    if (known) return { coder: { ...known }, deviceId: null };
    const valid =
      request.linkSecret !== undefined && verifyPreviewToken(this.secret, this.studyId, request.linkSecret, this.now());
    if (!valid) throw new HttpError(401, "This preview link has expired; open the preview again");
    const coder: Coder = {
      sessionId: this.coders.size + 1,
      joinedBy: "public",
      blocked: false,
      blockMessage: null,
      assignments: {},
      ended: null,
      started: new Date(this.now()),
      firstCompleted: null,
      deletionRequest: null,
      session: request.sessionRules ? previewSessionValues(request.sessionRules, request.urlParams ?? {}) : {},
      linkId: null,
      email: null,
      knownUnits: null,
      maxUnits: null,
    };
    this.coders.set(coder.sessionId, coder);
    this.devices.set(request.coderKey, coder.sessionId);
    return { coder: { ...coder }, deviceId: null };
  }

  /** Whether a device key has a session in this preview. */
  hasDevice(coderKey: string): boolean {
    return this.devices.has(coderKey);
  }

  /** Whether a continue key was made in this preview (and is a session's). */
  hasContinueKey(key: string): boolean {
    return this.continueKeys.has(key);
  }

  async addDevice(sessionId: number, coderKeys: string[]): Promise<number | null> {
    for (const key of coderKeys) this.devices.set(key, sessionId);
    return null;
  }

  /** A preview's devices have no rows. */
  async listDevices(): Promise<SessionDevice[]> {
    return [];
  }

  async removeDevice(): Promise<void> {}

  /** Previews keep nothing: no limits. */
  async checkAnswers(): Promise<void> {}

  /** Previews check the latest design on every request. */
  async deploymentStamp(): Promise<string | null> {
    return null;
  }

  async routeCoder(sessionId: number, loop: string, assignment: CoderAssignments[string]): Promise<void> {
    const coder = this.coders.get(sessionId);
    if (!coder) throw new HttpError(404, "Coder not found");
    coder.assignments = { ...coder.assignments, [loop]: assignment };
  }

  async setSessionValue(sessionId: number, name: string, value: string): Promise<string> {
    const coder = this.coders.get(sessionId);
    if (!coder) return value;
    if (!Object.hasOwn(coder.session, name)) coder.session = { ...coder.session, [name]: value };
    return coder.session[name]!;
  }

  async setEnded(sessionId: number, ended: SessionEnd | null): Promise<void> {
    const coder = this.coders.get(sessionId);
    if (!coder) throw new HttpError(404, "Coder not found");
    coder.ended = ended;
    if (ended?.outcome === "complete") coder.firstCompleted ??= new Date(ended.at);
  }

  /** Continue keys -> session id. */
  private continueKeys = new Map<string, number>();

  async continueKey(sessionId: number, made: string): Promise<string> {
    const found = [...this.continueKeys].find(([, session]) => session === sessionId);
    if (found) return found[0];
    this.continueKeys.set(made, sessionId);
    return made;
  }

  async replaceContinueKey(sessionId: number, key: string): Promise<void> {
    for (const [old, session] of this.continueKeys) if (session === sessionId) this.continueKeys.delete(old);
    this.continueKeys.set(key, sessionId);
  }

  /** A preview's coder has no participant id. */
  async continuedSession(key: string): Promise<ContinuedSession | null> {
    const sessionId = this.continueKeys.get(key);
    return sessionId === undefined ? null : { sessionId, participantId: null, joinedBy: "public" };
  }

  /** Deletion keys -> session id. */
  private deletionKeys = new Map<string, number>();

  /** Whether a deletion key was made in this preview. */
  hasDeletionKey(key: string): boolean {
    return this.deletionKeys.has(key);
  }

  async deletionKey(sessionId: number, made: string): Promise<string> {
    const found = [...this.deletionKeys].find(([, session]) => session === sessionId);
    if (found) return found[0];
    this.deletionKeys.set(made, sessionId);
    return made;
  }

  async requestDeletionByKey(key: string, request: DeletionRequest): Promise<boolean> {
    const sessionId = this.deletionKeys.get(key);
    if (sessionId === undefined) return false;
    await this.requestDeletion(sessionId, request);
    return true;
  }

  /** Previews keep nothing. */
  async setConditionSource(): Promise<void> {}

  async putCoderValues(write: CoderValuesWrite): Promise<void> {
    const values = this.coderAnswers(write.sessionId);
    for (const [name, value] of Object.entries(write.values)) {
      if (own(values, name)?.assigned || own(values, name)?.frozen) continue;
      values[name] = { value, assigned: write.assigned ?? false, frozen: false };
    }
  }

  async coderValues(sessionId: number): Promise<Record<string, CoderValue>> {
    return { ...this.coderAnswers(sessionId) };
  }

  async freezeCoderValues(sessionId: number, names: string[]): Promise<void> {
    const values = this.coderAnswers(sessionId);
    for (const name of names) {
      const value = own(values, name);
      if (value) values[name] = { ...value, frozen: true };
    }
  }

  private coderAnswers(sessionId: number): Record<string, CoderValue> {
    let values = this.values.get(sessionId);
    if (!values) this.values.set(sessionId, (values = {}));
    return values;
  }

  /** Previews keep nothing. */
  async recordDisplay(): Promise<void> {}

  async setKnownUnits(sessionId: number, count: number): Promise<void> {
    const coder = this.coders.get(sessionId);
    if (coder) coder.knownUnits = count;
  }

  async requestDeletion(sessionId: number, request: DeletionRequest): Promise<void> {
    const coder = this.coders.get(sessionId);
    if (coder) coder.deletionRequest = request;
  }

  async unitAnswers(sessionId: number, unitId: number): Promise<Record<string, VariableValue>> {
    return { ...this.annotations.get(`${unitId}/${sessionId}`)?.variables };
  }

  /** `<loop>/<unitId>/<sessionId>` -> a finished coding. */
  private codings = new Map<string, Coding>();
  private basis: string | null = null;

  async listCodings(filter: { loops?: string[]; sessionId?: number; withSession?: boolean }): Promise<Coding[]> {
    return [...this.codings.values()]
      .filter(
        (c) =>
          (filter.loops === undefined || filter.loops.includes(c.loop)) &&
          (filter.sessionId === undefined || c.sessionId === filter.sessionId),
      )
      .map((c) => (filter.withSession ? { ...c, session: this.coders.get(c.sessionId)?.session ?? {} } : c))
      .sort((a, b) => a.created.getTime() - b.created.getTime() || a.unitId - b.unitId);
  }

  async codingsBasis(): Promise<string | null> {
    return this.basis;
  }

  async replaceCodings(basis: string, codings: Coding[]): Promise<void> {
    this.codings = new Map(codings.map((c) => [`${c.loop}/${c.unitId}/${c.sessionId}`, c]));
    this.basis = basis;
  }

  /** `<loop>/<set>/<sessionId>/<unitId>` -> a lease. */
  private leases = new Map<string, Lease>();

  async listLeases(filter: { sets?: string[]; sessionId?: number }): Promise<Lease[]> {
    return [...this.leases.values()].filter(
      (l) =>
        (filter.sets === undefined || filter.sets.includes(l.set)) &&
        (filter.sessionId === undefined || l.sessionId === filter.sessionId),
    );
  }

  async putLeases(leases: Lease[], now: Date): Promise<void> {
    if (leases.length === 0) return;
    for (const [key, lease] of this.leases) {
      const abandoned = lease.expires < abandonedBefore(now) || !!this.coders.get(lease.sessionId)?.ended;
      if (abandoned) this.leases.delete(key);
    }
    for (const lease of leases) this.leases.set(`${lease.loop}/${lease.set}/${lease.sessionId}/${lease.unitId}`, lease);
  }

  async groupedCoders(): Promise<GroupedCoder[]> {
    return [...this.coders.values()].flatMap(({ session, ended, started, firstCompleted, blocked }) =>
      Object.keys(coderGroups(session)).length > 0 ? [{ session, ended, started, firstCompleted, blocked }] : [],
    );
  }

  async coderValuesOf(variables: string[]): Promise<DrawnCoder[]> {
    return [...this.values].flatMap(([sessionId, values]) => {
      const coder = this.coders.get(sessionId);
      if (!coder || !own(values, variables[0]!)) return [];
      const { session, ended, started, firstCompleted, blocked } = coder;
      const mine = Object.fromEntries(variables.flatMap((v) => (own(values, v) ? [[v, values[v]!.value]] : [])));
      return [{ values: mine, session, ended, started, firstCompleted, blocked }];
    });
  }

  /** One process, no concurrent writers but its own: runs `fn` as it is. */
  locked<T>(_key: string, fn: (store: Store) => Promise<T>): Promise<T> {
    return fn(this);
  }

  /** unitId/sessionId -> the unit version last shown. */
  private served = new Map<string, number>();

  async recordServe(sessionId: number, unitId: number, unitVersionId: number): Promise<void> {
    this.served.set(`${unitId}/${sessionId}`, unitVersionId);
  }

  async servedVersion(sessionId: number, unitId: number): Promise<number | null> {
    return this.served.get(`${unitId}/${sessionId}`) ?? null;
  }

  async putAnnotation(w: AnnotationWrite): Promise<void> {
    const now = new Date(this.now());
    const key = `${w.unitId}/${w.sessionId}`;
    const existing = this.annotations.get(key);
    this.annotations.set(key, {
      unitId: w.unitId,
      sessionId: w.sessionId,
      // A drawn value (`assigned`) doesn't replace one there
      variables: w.assigned ? { ...w.variables, ...existing?.variables } : { ...existing?.variables, ...w.variables },
      answered: (existing?.answered ?? false) || !w.assigned,
      created: existing?.created ?? now,
      updated: now,
    });
    for (const loop of w.codings ?? []) {
      const key = `${loop}/${w.unitId}/${w.sessionId}`;
      const existing = this.codings.get(key);
      this.codings.set(key, {
        loop,
        unitId: w.unitId,
        sessionId: w.sessionId,
        created: existing?.created ?? now,
        updated: now,
      });
    }
  }

  async answeredUnits(sessionId: number): Promise<number[]> {
    return [...this.annotations.values()].filter((a) => a.sessionId === sessionId && a.answered).map((a) => a.unitId);
  }

  async stopAnswers(filter: { variables: string[]; unitId?: number }): Promise<StopAnswer[]> {
    return [...this.annotations.values()].flatMap((a) =>
      filter.unitId !== undefined && a.unitId !== filter.unitId
        ? []
        : filter.variables.flatMap((variable) => {
            const value = own(a.variables, variable);
            const session = this.coders.get(a.sessionId)?.session ?? {};
            return value ? [{ unitId: a.unitId, sessionId: a.sessionId, variable, value, session }] : [];
          }),
    );
  }

  async listFinished(request: FinishedRequest): Promise<Finished[]> {
    const rows: Finished[] = [];
    for (const group of request.loops) {
      if (group.level === "coder") {
        for (const c of this.coders.values()) {
          if (request.sessionId !== undefined && c.sessionId !== request.sessionId) continue;
          const variables = Object.fromEntries(
            Object.entries(this.values.get(c.sessionId) ?? {}).map(([k, v]) => [k, v.value]),
          );
          if (group.variables.every((v) => Object.hasOwn(variables, v))) {
            rows.push({
              loop: group.loop,
              unitId: null,
              sessionId: c.sessionId,
              created: c.started,
            });
          }
        }
        continue;
      }
      for (const a of this.annotations.values()) {
        if (request.sessionId !== undefined && a.sessionId !== request.sessionId) continue;
        if (group.variables.every((v) => Object.hasOwn(a.variables, v))) {
          rows.push({
            loop: group.loop,
            unitId: a.unitId,
            sessionId: a.sessionId,
            created: a.created,
          });
        }
      }
    }
    return rows.sort((a, b) => a.created.getTime() - b.created.getTime());
  }
}
