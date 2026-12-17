import type {
  AnswerTiming,
  AnyVariableType,
  CoderUnitLoopItem,
  CoderUnitResponse,
  EndUnit,
  SessionResponse,
  CoderTopLevelItem,
  VariableValue,
} from "@annotinder/contracts";
import { collectQuestions, resolveVariable, unitLoops, validateVariables } from "@annotinder/contracts";
import { CoderApiError, type CoderApi } from "../api/httpCoderApi";
import { loopVariables } from "./items";

// Tests only: an in-memory coder server with the real server's rules for
// what the coding client sees (docs/api/coder.md): the next units are the
// unfinished ones first, a finished unit can be fetched again with its
// answers, a reloaded session knows its finished units and coder-level
// answers, and an ended session shows its ending until it is reopened.
// Posted answers are checked as the server checks them (contracts
// `validateVariables`): a unit is complete, and every answer fits its question.

export interface FakeUnit {
  id: number;
  externalId?: string;
  data?: Record<string, unknown>;
  practice?: CoderUnitResponse["practice"];
  /** A test unit in a design with stop items (`CoderUnitResponse.ignoresStops`). */
  ignoresStops?: true;
}

export interface FakeCoderServerOptions {
  /** The design's items (as coders get them). */
  items: CoderTopLevelItem[];
  /** Units per loop key (the loop's id: `loop_1`, …; contracts `unitLoops`). */
  units?: Record<string, FakeUnit[]>;
  /** Values `assignCondition` gives, by name (default: the first option). */
  computed?: Record<string, VariableValue>;
  /** Whether the coder can go back after finishing (`reopen`); default yes. */
  reopen?: boolean;
  /** Units, by `<loop>/<unitId>`, that other coders' answers stop: a save point there says so (`stop`). */
  stopped?: string[];
  title?: string;
}

export interface FakeCoderServer extends CoderApi {
  /** Coder-level answers as stored. */
  coder: Record<string, VariableValue>;
  /** Unit answers as stored, by `<loop>/<unitId>`. */
  answers: Map<string, Record<string, VariableValue>>;
  /** Finished units per loop, in the order they were finished. */
  done: Map<string, number[]>;
  /** How the session ended, if it did. */
  ended: { item?: string; unit?: EndUnit; outcome: "complete" | "quit" } | null;
  /** Units handed out by `getNextUnits` (with repeats), per loop. */
  served: Map<string, number[]>;
  /** The coder's groups, which units come with (null: the study has no group sets). */
  groups: Record<string, string> | null;
  /** Every API call, by name. */
  calls: string[];
  /**
   * A new design version: the session's codebook becomes `items`, and the
   * next request (other than loading the session) answers 409
   * `design_changed` without storing anything, as the server does.
   */
  redeploy(items: CoderTopLevelItem[]): void;
  /**
   * The researcher gives the coder more units in a loop, without a deploy:
   * the next submitted unit says so, and the next session load opens a
   * finished session again.
   */
  addUnits(loop: string, more: FakeUnit[]): void;
  /** The next request whose call name starts with `call` (e.g. `endSession`) fails, storing nothing. */
  fail(call: string, error?: Error): void;
}

/** The deletion key of the fake server's one session. */
export const FAKE_DELETION_KEY = "fake-deletion-key-0001";

const unitResponse = (unit: FakeUnit, variables: Record<string, VariableValue>): CoderUnitResponse => ({
  id: unit.id,
  externalId: unit.externalId ?? `unit-${unit.id}`,
  data: (unit.data ?? {}) as CoderUnitResponse["data"],
  variables,
  ...(unit.practice ? { practice: unit.practice } : {}),
  ...(unit.ignoresStops ? { ignoresStops: true as const } : {}),
});

export function fakeCoderServer(options: FakeCoderServerOptions): FakeCoderServer {
  const units = options.units ?? {};
  let items = options.items;
  let loops = unitLoops(items as never).map(({ key }) => key);
  /** The client's codebook is out of date: the next request is refused. */
  let stale = false;
  /** Units were added since the last session load (`addUnits`): told with the next submitted unit. */
  let unitsChanged = false;
  /** Requests to fail once (`fail`), by the start of their call name. */
  const failing = new Map<string, Error>();
  /** Logs a request, and refuses it if it was set to fail or the client's codebook is out of date. */
  const request = (call: string) => {
    server.calls.push(call);
    for (const [start, error] of failing) {
      if (!call.startsWith(start)) continue;
      failing.delete(start);
      throw error;
    }
    if (!stale) return;
    stale = false;
    throw new CoderApiError("A new version of the study was deployed", 409, "design_changed");
  };
  /** Refuses answers the server refuses (400): unknown questions, values that don't fit. */
  const validate = (types: Map<string, AnyVariableType>, variables: Record<string, VariableValue>) => {
    const errors = validateVariables(types, variables);
    if (errors.length > 0) throw new CoderApiError(errors.join("; "), 400);
  };
  /** A loop's questions for a unit, with options from data as the unit and its answers give them. */
  const unitTypes = (loop: string, unit: FakeUnit | undefined, answers: Record<string, VariableValue>) => {
    const item = unitLoops(items as never).find(({ key }) => key === loop)?.loop;
    const types = item ? loopVariables(item as CoderUnitLoopItem) : new Map<string, AnyVariableType>();
    const ctx = { unit: unit?.data, answers, questions: types };
    return new Map([...types].map(([name, variable]) => [name, resolveVariable(variable, ctx)]));
  };
  const coderTypes = () => {
    const { questions, loopOf } = collectQuestions(items);
    return new Map([...questions].filter(([name]) => loopOf.get(name) === null));
  };
  const server: FakeCoderServer = {
    coder: {},
    answers: new Map(),
    done: new Map(),
    ended: null,
    served: new Map(),
    groups: null,
    calls: [],

    redeploy(next: CoderTopLevelItem[]) {
      items = next;
      loops = unitLoops(items as never).map(({ key }) => key);
      stale = true;
    },

    addUnits(loop: string, more: FakeUnit[]) {
      units[loop] = [...(units[loop] ?? []), ...more];
      unitsChanged = true;
    },

    fail(call: string, error: Error = new CoderApiError(`${call} failed`, 400)) {
      failing.set(call, error);
    },

    async getSession(): Promise<SessionResponse> {
      server.calls.push("getSession");
      // New units open a finished session again while it can be reopened (as the server's noticeNewUnits)
      const reopened = unitsChanged && server.ended?.outcome === "complete" && options.reopen !== false;
      if (reopened) server.ended = null;
      stale = false;
      unitsChanged = false;
      return {
        sessionId: 1,
        version: 1,
        codebook: {
          id: 1,
          title: options.title ?? null,
          items,
          urlParams: [],
        } as unknown as SessionResponse["codebook"],
        progress: loops.map((key) => ({
          loop: key,
          doneUnitIds: [...(server.done.get(key) ?? [])],
          totalUnits: (units[key] ?? []).length,
          openUnits: (units[key] ?? []).filter((u) => !(server.done.get(key) ?? []).includes(u.id)).length,
        })) as SessionResponse["progress"],
        variables: { ...server.coder },
        frozen: [],
        session: {},
        ended: server.ended ? { outcome: server.ended.outcome, item: server.ended.item } : null,
        reopen: server.ended && options.reopen !== false ? { until: null } : null,
        newUnits: reopened ? { count: 1, message: "You have new units" } : null,
      } as unknown as SessionResponse;
    },

    async getNextUnits(loop: string, count = 1) {
      request(`getNextUnits:${loop}`);
      const done = new Set(server.done.get(loop) ?? []);
      const next = (units[loop] ?? []).filter((u) => !done.has(u.id)).slice(0, count);
      server.served.set(loop, [...(server.served.get(loop) ?? []), ...next.map((u) => u.id)]);
      return { units: next.map((u) => unitResponse(u, {})), ...(server.groups ? { groups: server.groups } : {}) };
    },

    async getLoopUnit(loop: string, unitId: number) {
      request(`getLoopUnit:${loop}/${unitId}`);
      const unit = (units[loop] ?? []).find((u) => u.id === unitId);
      if (!unit) throw Object.assign(new Error("Unit not found"), { status: 404 });
      return unitResponse(unit, server.answers.get(`${loop}/${unitId}`) ?? {});
    },

    async postUnitVariables(
      unitId: number,
      variables: Record<string, VariableValue>,
      loop = "1",
      _timings?: Record<string, AnswerTiming>,
      stop?: number,
    ) {
      if (stop !== undefined) {
        request(`postUnitVariables:${loop}/${unitId}@stop${stop}`);
        server.answers.set(`${loop}/${unitId}`, { ...server.answers.get(`${loop}/${unitId}`), ...variables });
        return options.stopped?.includes(`${loop}/${unitId}`) ? { stop: true as const } : {};
      }
      request(`postUnitVariables:${loop}/${unitId}`);
      const unit = (units[loop] ?? []).find((u) => u.id === unitId);
      const types = unitTypes(loop, unit, { ...server.answers.get(`${loop}/${unitId}`), ...variables });
      const missing = [...types.keys()].filter((name) => !(name in variables));
      if (missing.length > 0) throw new CoderApiError(`Unit not finished: no answer for ${missing.join(", ")}`, 400);
      validate(types, variables);
      server.answers.set(`${loop}/${unitId}`, variables);
      const done = server.done.get(loop) ?? [];
      if (!done.includes(unitId)) server.done.set(loop, [...done, unitId]);
      return unitsChanged ? { unitsChanged: true } : {};
    },

    async postCoderVariables(variables: Record<string, VariableValue>) {
      request("postCoderVariables");
      validate(coderTypes(), variables);
      Object.assign(server.coder, variables);
    },

    async assignCondition(name: string) {
      request(`assignCondition:${name}`);
      const value = options.computed?.[name] ?? ({ done: true, values: [{ value: "a" }] } as VariableValue);
      server.coder[name] = value;
      return value;
    },

    async endSession(item?: string, unit?: EndUnit) {
      request(`endSession:${item ?? ""}`);
      server.ended = { item, unit, outcome: "complete" };
      return { reopen: options.reopen === false ? null : { until: null } } as never;
    },

    async reopenSession() {
      request("reopenSession");
      server.ended = null;
    },

    async quitSession() {
      request("quitSession");
      server.ended ??= { outcome: "quit" };
      return { deletionKey: FAKE_DELETION_KEY };
    },

    async requestDeletion(key: string) {
      request(`requestDeletion:${key}`);
    },
  };
  return server;
}
