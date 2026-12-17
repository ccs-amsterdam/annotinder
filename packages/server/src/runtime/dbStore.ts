import type { DeviceDetails } from "../shared/devices.js";
import {
  MAX_DISPLAY_CHANGES,
  signsIn,
  type ConditionSource,
  type DeletionRequest,
  type DisplayEntry,
  type SessionDevice,
  type SessionEnd,
  type VariableValue,
  type ServedKind,
} from "@annotinder/contracts";
import { and, asc, eq, inArray, isNotNull, isNull, lt, or, sql, type AnyColumn } from "drizzle-orm";
import { withoutTimeLimits, type Db } from "../db/index.js";
import { anyOf } from "../db/sql.js";
import {
  annotationValues,
  coders,
  coderSessions,
  deployments,
  studies,
  sessionDevices,
  unitCodings,
  unitLeases,
  unitServes,
  unitVersions,
} from "../db/schema/index.js";
import { coderAnswers, putCoderValues, toCoder } from "../shared/coders.js";
import { getDeploymentSpec, getPreviewSpec } from "../shared/deployments.js";
import { listFinished } from "../shared/finished.js";
import { HttpError } from "../shared/http.js";
import { getSettings } from "../shared/accounts.js";
import { checkAnswerSize, studyLimits } from "../shared/limits.js";
import { servedUnits } from "../shared/units.js";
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
import { advisoryLock, inTurn, lockUnits } from "../db/locks.js";
import { insertCodings, putAnnotation } from "../shared/annotations.js";
import { addDevice, findOrCreateCoder, knownCoder, type Started } from "./startSession.js";
import { coderLeft } from "../shared/joining.js";
import { claimsByDevice } from "../shared/claimLinks.js";
import { identityValues } from "./sessionValues.js";
import { coderIdentity } from "../shared/studyCoders.js";
import { abandonedBefore, type DrawnCoder, type GroupedCoder, type Store } from "./store.js";

/** 409 `claim_device`: the device's session is of a team's coder without an address or login, who signs in and joins first. */
const claimDevice = () =>
  new HttpError(409, "Sign in to go on: you join as the coder of this device's session", "claim_device");

/** A study's data in the database. */
export class DbStore implements Store {
  constructor(
    private db: Db,
    private studyId: number,
    /** Use the latest design instead of the deployed one (previews). */
    private preview = false,
  ) {}

  /** This study's session (by id). */
  private sessionWhere(sessionId: number) {
    return and(eq(coderSessions.studyId, this.studyId), eq(coderSessions.id, sessionId));
  }

  async deploymentStamp(): Promise<string | null> {
    if (this.preview) return null;
    const [found] = await this.db
      .select({
        stamp: sql<string>`concat_ws('/', ${deployments.version}, ${deployments.annotationEpoch}, ${deployments.revision}, ${studies.suspendedAt} IS NOT NULL)`,
      })
      .from(studies)
      .leftJoin(deployments, eq(deployments.studyId, studies.id))
      .where(eq(studies.id, this.studyId));
    return found?.stamp ?? "";
  }

  async getDeployment(): Promise<DeploymentSpec> {
    if ((await this.db.$count(studies, and(eq(studies.id, this.studyId), isNotNull(studies.suspendedAt)))) > 0) {
      throw new HttpError(403, "This study isn't available", "study_suspended");
    }
    const spec = this.preview
      ? await getPreviewSpec(this.db, this.studyId)
      : await getDeploymentSpec(this.db, this.studyId);
    if (!spec) throw new HttpError(404, this.preview ? "Study has no design yet" : "Study is not deployed");
    return spec;
  }

  /** Units as deployed (their current versions; a preview: the drafts). */
  async getUnits(ids: number[], live: boolean): Promise<Unit[]> {
    if (ids.length === 0) return [];
    return servedUnits(this.db, this.studyId, live, ids);
  }

  async listCoders(): Promise<Coder[]> {
    const found = await this.db
      .select({ session: coderSessions, coder: coders })
      .from(coderSessions)
      .innerJoin(coders, and(eq(coders.studyId, coderSessions.studyId), eq(coders.coder, coderSessions.coder)))
      .where(eq(coderSessions.studyId, this.studyId))
      .orderBy(asc(coderSessions.id));
    return found.map((row) => toCoder(row.session, row.coder));
  }

  async sessionIdentity(coder: Coder): Promise<Record<string, string>> {
    const who = coder.session.coder ? await coderIdentity(this.db, this.studyId, coder.session.coder) : undefined;
    return identityValues(who, coder.email);
  }

  async resolveCoder(request: ResolveCoderRequest): Promise<ResolvedCoder> {
    const keys = [request.coderKey, ...(request.otherKeys ?? [])];
    const resolved = (found: Started) => {
      // A team's coder who left gets nothing more; one without an address or login is claimed first (docs/coder-identity.md §5)
      if (found.coder.leftAt) throw coderLeft();
      if (claimsByDevice(found.coder)) throw claimDevice();
      return { coder: toCoder(found.session, found.coder), deviceId: found.deviceId };
    };
    // The common case, a device that has a session here: one query.
    const known = request.newSession ? null : await knownCoder(this.db, this.studyId, keys);
    // Only a coder who signs in follows the login
    if (known && !(request.followLogin && signsIn(known.coder.joinedBy))) return resolved(known);
    // The login only where it matters (read before the transaction: it is another query).
    const login = (await request.login?.()) ?? null;
    if (known) {
      // Following the login: a session of another login's coder is left for the login's
      if (!login || known.coder.userId === login.id) return resolved(known);
      request = { ...request, newSession: true };
    }
    // A researcher of the study on its link (read as the login: before the transaction)
    const researcher = (await request.researcher?.()) ?? false;
    await request.beforeNewSession?.();
    return this.db.transaction(async (tx) => {
      // One at a time per device: of two first requests at once, the second finds the session the first made
      await advisoryLock(tx, `device:${request.coderKey}`);
      const started = request.newSession ? null : await knownCoder(tx, this.studyId, keys);
      return resolved(started ?? (await findOrCreateCoder(tx, this.studyId, request, { login, researcher })));
    });
  }

  coderValues(sessionId: number): Promise<Record<string, CoderValue>> {
    return coderAnswers(this.db, this.studyId, sessionId);
  }

  async freezeCoderValues(sessionId: number, names: string[]): Promise<void> {
    if (names.length === 0) return;
    const a = annotationValues;
    await this.db
      .update(a)
      .set({ frozen: true })
      .where(
        and(
          eq(a.studyId, this.studyId),
          eq(a.sessionId, sessionId),
          isNull(a.unitId),
          isNull(a.retiredAt),
          eq(a.frozen, false),
          inArray(a.variable, names),
        ),
      );
  }

  async putCoderValues(write: CoderValuesWrite): Promise<void> {
    await this.db.transaction((tx) => putCoderValues(tx, this.studyId, write));
  }

  async addDevice(sessionId: number, coderKeys: string[], device: DeviceDetails): Promise<number | null> {
    const [first, ...others] = coderKeys;
    const id = await addDevice(this.db, this.studyId, sessionId, first!, device);
    for (const key of others) await addDevice(this.db, this.studyId, sessionId, key, device, id);
    return id;
  }

  async listDevices(sessionId: number, currentRow: number | null): Promise<SessionDevice[]> {
    const d = sessionDevices;
    const rows = await this.db
      .select({
        id: d.id,
        sameDeviceAs: d.sameDeviceAs,
        deviceType: d.deviceType,
        browser: d.browser,
        os: d.os,
        created: d.created,
      })
      .from(d)
      .where(and(eq(d.studyId, this.studyId), eq(d.sessionId, sessionId), isNotNull(d.keyHash)))
      .orderBy(asc(d.id));
    // The device asking, by its first row (it may have come with its other key)
    const asking = rows.find((row) => row.id === currentRow);
    const current = asking && (asking.sameDeviceAs ?? asking.id);
    return rows
      .filter((row) => row.sameDeviceAs === null)
      .map((row) => ({
        id: row.id,
        deviceType: row.deviceType,
        browser: row.browser,
        os: row.os,
        created: row.created,
        current: row.id === current,
      }));
  }

  async removeDevice(sessionId: number, deviceId: number): Promise<void> {
    const d = sessionDevices;
    await this.db
      .update(d)
      .set({ keyHash: null })
      .where(
        and(
          eq(d.studyId, this.studyId),
          eq(d.sessionId, sessionId),
          or(eq(d.id, deviceId), eq(d.sameDeviceAs, deviceId)),
        ),
      );
  }

  /** The answer size and the study's answer limit, and its answers so far: read again at most once a minute. */
  private answerRules: { at: number; answerBytes: number; max: number | null; count: number } | null = null;

  async checkAnswers(variables: Record<string, VariableValue>): Promise<void> {
    const now = Date.now();
    if (!this.answerRules || now - this.answerRules.at > 60_000) {
      const { answerBytes } = await getSettings(this.db);
      const { limits } = await studyLimits(this.db, this.studyId);
      const max = limits.answersPerStudy ?? null;
      const count =
        max === null ? 0 : await this.db.$count(annotationValues, eq(annotationValues.studyId, this.studyId));
      this.answerRules = { at: now, answerBytes, max, count };
    }
    const rules = this.answerRules;
    for (const [name, value] of Object.entries(variables)) checkAnswerSize(name, value, rules.answerBytes);
    const added = Object.keys(variables).length;
    // Counts rewritten answers too, until the next read: a little early at worst.
    if (rules.max !== null && rules.count + added > rules.max) {
      throw new HttpError(403, "This study has reached its limit on answers", "study_full");
    }
    rules.count += added;
  }

  async routeCoder(sessionId: number, loop: string, assignment: CoderAssignments[string]): Promise<void> {
    // Merged into the stored marks, so two loops at once don't overwrite each other.
    const updated = await this.db
      .update(coderSessions)
      .set({
        assignments: sql`coalesce(${coderSessions.assignments}, '{}'::jsonb) || jsonb_build_object(${loop}::text, ${JSON.stringify(assignment)}::jsonb)`,
      })
      .where(this.sessionWhere(sessionId))
      .returning({ id: coderSessions.id });
    if (updated.length === 0) throw new HttpError(404, "Coder not found");
  }

  async setSessionValue(sessionId: number, name: string, value: string): Promise<string> {
    // Set once: a value already there stays
    const [updated] = await this.db
      .update(coderSessions)
      .set({
        session: sql`CASE WHEN ${coderSessions.session} ? ${name}::text THEN ${coderSessions.session} ELSE ${coderSessions.session} || jsonb_build_object(${name}::text, ${value}::text) END`,
      })
      .where(this.sessionWhere(sessionId))
      .returning({ value: sql<string>`${coderSessions.session}->>${name}::text` });
    return updated?.value ?? value;
  }

  async setEnded(sessionId: number, ended: SessionEnd | null): Promise<void> {
    const updated = await this.db
      .update(coderSessions)
      .set({
        ended,
        ...(ended?.outcome === "complete"
          ? {
              firstCompleted: sql`coalesce(${coderSessions.firstCompleted}, ${new Date(ended.at).toISOString()}::timestamptz)`,
            }
          : {}),
      })
      .where(this.sessionWhere(sessionId))
      .returning({ id: coderSessions.id });
    if (updated.length === 0) throw new HttpError(404, "Coder not found");
  }

  async setKnownUnits(sessionId: number, count: number): Promise<void> {
    await this.db.update(coderSessions).set({ knownUnits: count }).where(this.sessionWhere(sessionId));
  }

  async continueKey(sessionId: number, made: string): Promise<string> {
    const [found] = await this.db
      .update(coderSessions)
      .set({ continueKey: sql`coalesce(${coderSessions.continueKey}, ${made})` })
      .where(this.sessionWhere(sessionId))
      .returning({ key: coderSessions.continueKey });
    if (!found?.key) throw new HttpError(404, "Coder not found");
    return found.key;
  }

  async replaceContinueKey(sessionId: number, key: string): Promise<void> {
    await this.db.update(coderSessions).set({ continueKey: key }).where(this.sessionWhere(sessionId));
  }

  async continuedSession(key: string): Promise<ContinuedSession | null> {
    const [found] = await this.db
      .select({ sessionId: coderSessions.id, participantId: coders.participantId, joinedBy: coders.joinedBy })
      .from(coderSessions)
      .innerJoin(coders, and(eq(coders.studyId, coderSessions.studyId), eq(coders.coder, coderSessions.coder)))
      .where(and(eq(coderSessions.studyId, this.studyId), eq(coderSessions.continueKey, key)));
    return found ?? null;
  }

  async requestDeletion(sessionId: number, request: DeletionRequest): Promise<void> {
    await this.db.update(coderSessions).set({ deletionRequest: request }).where(this.sessionWhere(sessionId));
  }

  async deletionKey(sessionId: number, made: string): Promise<string> {
    const [found] = await this.db
      .update(coderSessions)
      .set({ deletionKey: sql`coalesce(${coderSessions.deletionKey}, ${made})` })
      .where(this.sessionWhere(sessionId))
      .returning({ key: coderSessions.deletionKey });
    if (!found?.key) throw new HttpError(404, "Coder not found");
    return found.key;
  }

  async requestDeletionByKey(key: string, request: DeletionRequest): Promise<boolean> {
    const updated = await this.db
      .update(coderSessions)
      .set({ deletionRequest: request })
      .where(and(eq(coderSessions.studyId, this.studyId), eq(coderSessions.deletionKey, key)))
      .returning({ id: coderSessions.id });
    return updated.length > 0;
  }

  async setConditionSource(sessionId: number, name: string, source: ConditionSource): Promise<void> {
    await this.db
      .update(coderSessions)
      .set({
        conditionSources: sql`jsonb_build_object(${name}::text, ${source}::text) || ${coderSessions.conditionSources}`,
      })
      .where(this.sessionWhere(sessionId));
  }

  async recordDisplay(sessionId: number, entry: DisplayEntry): Promise<void> {
    // Appended when it differs from the last one, while there are fewer than the most
    const change = JSON.stringify({ ...entry, at: new Date().toISOString() });
    await this.db
      .update(coderSessions)
      .set({ display: sql`${coderSessions.display} || jsonb_build_array(${change}::jsonb)` })
      .where(
        and(
          this.sessionWhere(sessionId),
          sql`jsonb_array_length(${coderSessions.display}) < ${MAX_DISPLAY_CHANGES}`,
          sql`(jsonb_array_length(${coderSessions.display}) = 0 OR (${coderSessions.display} -> -1) - 'at' <> ${JSON.stringify(entry)}::jsonb)`,
        ),
      );
  }

  async listFinished(request: FinishedRequest): Promise<Finished[]> {
    return request.loops.length === 0 ? [] : listFinished(this.db, this.studyId, request);
  }

  async unitAnswers(sessionId: number, unitId: number): Promise<Record<string, VariableValue>> {
    const a = annotationValues;
    const found = await this.db
      .select({ variable: a.variable, value: a.value })
      .from(a)
      .where(and(eq(a.studyId, this.studyId), eq(a.sessionId, sessionId), eq(a.unitId, unitId), isNull(a.retiredAt)));
    return Object.fromEntries(found.map((r) => [r.variable, r.value]));
  }

  async answeredUnits(sessionId: number): Promise<number[]> {
    const a = annotationValues;
    const found = await this.db
      .selectDistinct({ unitId: a.unitId })
      .from(a)
      .where(
        and(
          eq(a.studyId, this.studyId),
          eq(a.sessionId, sessionId),
          isNotNull(a.unitId),
          isNull(a.retiredAt),
          eq(a.assigned, false),
        ),
      );
    return found.flatMap((r) => (r.unitId === null ? [] : [r.unitId]));
  }

  async stopAnswers(filter: { variables: string[]; unitId?: number }): Promise<StopAnswer[]> {
    if (filter.variables.length === 0) return [];
    const a = annotationValues;
    const found = await this.db
      .select({
        unitId: a.unitId,
        sessionId: a.sessionId,
        variable: a.variable,
        value: a.value,
        session: coderSessions.session,
      })
      .from(a)
      .innerJoin(coderSessions, eq(coderSessions.id, a.sessionId))
      .where(
        and(
          eq(a.studyId, this.studyId),
          anyOf(a.variable, filter.variables),
          filter.unitId === undefined ? isNotNull(a.unitId) : eq(a.unitId, filter.unitId),
          isNull(a.retiredAt),
        ),
      );
    return found.flatMap((r) => (r.unitId === null ? [] : [{ ...r, unitId: r.unitId }]));
  }

  async listCodings(filter: { loops?: string[]; sessionId?: number; withSession?: boolean }): Promise<Coding[]> {
    // Times as epoch ms: picking divided units reads every coding of their loops, and parsing timestamps dominated.
    const epochMs = (column: AnyColumn) => sql<number>`(extract(epoch FROM ${column}) * 1000)::float8`;
    const columns = {
      loop: unitCodings.loopKey,
      unitId: unitCodings.unitId,
      sessionId: unitCodings.sessionId,
      created: epochMs(unitCodings.created),
      updated: epochMs(unitCodings.updated),
    };
    const where = and(
      eq(unitCodings.studyId, this.studyId),
      filter.loops === undefined ? undefined : anyOf(unitCodings.loopKey, filter.loops),
      filter.sessionId === undefined ? undefined : eq(unitCodings.sessionId, filter.sessionId),
    );
    const order = [asc(unitCodings.created), asc(unitCodings.unitId)];
    const found = filter.withSession
      ? await this.db
          .select({ ...columns, session: coderSessions.session })
          .from(unitCodings)
          .innerJoin(coderSessions, eq(coderSessions.id, unitCodings.sessionId))
          .where(where)
          .orderBy(...order)
      : await this.db
          .select(columns)
          .from(unitCodings)
          .where(where)
          .orderBy(...order);
    return found.map((r) => ({ ...r, created: new Date(r.created), updated: new Date(r.updated) }));
  }

  async codingsBasis(): Promise<string | null> {
    if (this.preview) return null;
    const [deployment] = await this.db
      .select({ basis: deployments.codingsBasis })
      .from(deployments)
      .where(eq(deployments.studyId, this.studyId));
    return deployment?.basis ?? null;
  }

  async replaceCodings(basis: string, codings: Coding[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(unitCodings).where(eq(unitCodings.studyId, this.studyId));
      await insertCodings(tx, this.studyId, codings);
      await tx.update(deployments).set({ codingsBasis: basis }).where(eq(deployments.studyId, this.studyId));
    });
  }

  async listLeases(filter: { sets?: string[]; sessionId?: number }): Promise<Lease[]> {
    return this.db
      .select({
        loop: unitLeases.loopKey,
        set: unitLeases.setName,
        sessionId: unitLeases.sessionId,
        unitId: unitLeases.unitId,
        expires: unitLeases.expires,
      })
      .from(unitLeases)
      .where(
        and(
          eq(unitLeases.studyId, this.studyId),
          filter.sets === undefined ? undefined : anyOf(unitLeases.setName, filter.sets),
          filter.sessionId === undefined ? undefined : eq(unitLeases.sessionId, filter.sessionId),
        ),
      );
  }

  async putLeases(leases: Lease[], now: Date): Promise<void> {
    if (leases.length === 0) return;
    const ended = this.db
      .select({ id: coderSessions.id })
      .from(coderSessions)
      .where(and(eq(coderSessions.studyId, this.studyId), isNotNull(coderSessions.ended)));
    await this.db
      .delete(unitLeases)
      .where(
        and(
          eq(unitLeases.studyId, this.studyId),
          or(lt(unitLeases.expires, abandonedBefore(now)), inArray(unitLeases.sessionId, ended)),
        ),
      );
    await this.db
      .insert(unitLeases)
      .values(
        leases.map((l) => ({
          studyId: this.studyId,
          loopKey: l.loop,
          setName: l.set,
          sessionId: l.sessionId,
          unitId: l.unitId,
          expires: l.expires,
        })),
      )
      .onConflictDoUpdate({
        target: [unitLeases.studyId, unitLeases.loopKey, unitLeases.setName, unitLeases.sessionId, unitLeases.unitId],
        set: { expires: sql`excluded.expires` },
      });
  }

  async groupedCoders(): Promise<GroupedCoder[]> {
    const found = await this.db
      .select({
        session: coderSessions.session,
        ended: coderSessions.ended,
        started: coderSessions.created,
        firstCompleted: coderSessions.firstCompleted,
        blockedAt: coders.blockedAt,
      })
      .from(coderSessions)
      .innerJoin(coders, and(eq(coders.studyId, coderSessions.studyId), eq(coders.coder, coderSessions.coder)))
      .where(
        and(
          eq(coderSessions.studyId, this.studyId),
          sql`EXISTS (SELECT 1 FROM jsonb_object_keys(${coderSessions.session}) k WHERE starts_with(k, 'groups.'))`,
        ),
      );
    return found.map(({ blockedAt, ...c }) => ({ ...c, blocked: blockedAt !== null }));
  }

  async coderValuesOf(variables: string[]): Promise<DrawnCoder[]> {
    const a = annotationValues;
    /** A coder's live coder-level answer to `variable`. */
    const coderLevel = (variable: string | string[]) =>
      and(
        eq(a.studyId, this.studyId),
        isNull(a.unitId),
        isNull(a.retiredAt),
        Array.isArray(variable) ? inArray(a.variable, variable) : eq(a.variable, variable),
      );
    // The coders who answered the first variable, with their answers to all of them
    const answeredFirst = this.db.select({ sessionId: a.sessionId }).from(a).where(coderLevel(variables[0]!));
    const found = await this.db
      .select({
        sessionId: a.sessionId,
        variable: a.variable,
        value: a.value,
        session: coderSessions.session,
        ended: coderSessions.ended,
        started: coderSessions.created,
        firstCompleted: coderSessions.firstCompleted,
        blockedAt: coders.blockedAt,
      })
      .from(a)
      .innerJoin(coderSessions, eq(coderSessions.id, a.sessionId))
      .innerJoin(coders, and(eq(coders.studyId, coderSessions.studyId), eq(coders.coder, coderSessions.coder)))
      .where(and(coderLevel(variables), inArray(a.sessionId, answeredFirst)));
    const byCoder = new Map<number, DrawnCoder>();
    for (const r of found) {
      if (!byCoder.has(r.sessionId))
        byCoder.set(r.sessionId, {
          values: {},
          session: r.session,
          ended: r.ended,
          started: r.started,
          firstCompleted: r.firstCompleted,
          blocked: r.blockedAt !== null,
        });
      byCoder.get(r.sessionId)!.values[r.variable] = r.value;
    }
    return [...byCoder.values()];
  }

  locked<T>(key: string, fn: (store: Store) => Promise<T>, options: { long?: boolean } = {}): Promise<T> {
    const lock = `${this.studyId}/${key}`;
    // In this process, one at a time before taking a connection: requests
    // waiting for the database lock would otherwise hold the whole pool.
    return inTurn(this.db, lock, () =>
      this.db.transaction(async (tx) => {
        if (options.long) await withoutTimeLimits(tx);
        await advisoryLock(tx, lock);
        return fn(new DbStore(tx, this.studyId, this.preview));
      }),
    );
  }

  putAnnotation(write: AnnotationWrite): Promise<void> {
    return putAnnotation(this.db, this.studyId, write);
  }

  async recordServe(sessionId: number, unitId: number, unitVersionId: number, kind: ServedKind): Promise<void> {
    await this.db.transaction(async (tx) => {
      // No deploy deletes the version meanwhile; one deleted just before: none recorded
      await lockUnits(tx, this.studyId, "read");
      const [version] = await tx
        .select({ id: unitVersions.id })
        .from(unitVersions)
        .where(eq(unitVersions.id, unitVersionId));
      await tx
        .insert(unitServes)
        .values({ studyId: this.studyId, sessionId, unitId, unitVersionId: version?.id ?? null, kind })
        .onConflictDoUpdate({
          target: [unitServes.sessionId, unitServes.unitId],
          set: { unitVersionId: sql`excluded.unit_version_id` },
          setWhere: sql`${unitServes.unitVersionId} IS DISTINCT FROM excluded.unit_version_id`,
        });
    });
  }

  async servedVersion(sessionId: number, unitId: number): Promise<number | null> {
    const [served] = await this.db
      .select({ versionId: unitServes.unitVersionId })
      .from(unitServes)
      .where(and(eq(unitServes.sessionId, sessionId), eq(unitServes.unitId, unitId)));
    return served?.versionId ?? null;
  }
}
