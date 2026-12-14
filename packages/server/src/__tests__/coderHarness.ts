import { beforeEach, expect } from "vitest";
import type {
  CoderResponse,
  CoderUnitResponse,
  DeploymentResponse,
  SessionResponse,
  UnitData,
  VariableValue,
} from "@annotinder/contracts";
import { PUBLIC_JOIN, splitDesignItems, type Distribution, type Join, type SessionSpec } from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { eq } from "drizzle-orm";
import { units } from "../db/schema/index.js";
import { unitDraftData } from "../db/sql.js";
import { emptyDb, query } from "./testDb.js";
import { seed } from "../seed.js";
import { DEMO_PUBLIC_ID } from "../db/publicId.js";
import { createApp, type AppOptions } from "../app.js";
import { ensureUser } from "../shared/accounts.js";
import { createSession } from "../shared/sessions.js";
import { CLIENT_ID, CLIENT_SECRET, ISSUER, mockIssuer } from "./mockIssuer.js";
import type { RuntimeOptions } from "../runtime/runtime.js";
import type { Store } from "../runtime/store.js";

// What the coder tests (coder.*.test.ts) share. End-to-end: client -> server
// -> database, through the app's fetch handler (no sockets), on the seeded
// demo study, emptied before each test. A new app on the same database is a
// restart (`restart`, `useServer`).

/** A coder's login: a verified email, no second factor needed. */
export const CODER_LOGIN = { mfa: false, authTime: null, issuer: "https://idp.test" };

/**
 * Makes this how coders join study 1: the draft (the next deploy applies
 * it), set without asking about the coders who are in. `deployed`: also
 * what is deployed now, as if a deploy had applied it.
 */
export async function setJoin(join: Join, { deployed = false } = {}): Promise<void> {
  await query(db, 'UPDATE studies SET "join" = $1 WHERE id = 1', [JSON.stringify(join)]);
  if (deployed)
    await query(db, 'UPDATE deployments SET "join" = $1, revision = revision + 1 WHERE study_id = 1', [
      JSON.stringify(join),
    ]);
}

/**
 * Design items as a design to save (their Session item as its `session`,
 * coder items in coder blocks: `inBlocks`).
 * A test's Session item may say how coders join (`join`, the study's
 * setting): study 1 gets it (`setJoin`), by a public link when it says
 * nothing. Returns the design and the way of joining.
 */
export async function designFor(items: object[]) {
  const split = splitDesignItems(inBlocks(items));
  const { join = PUBLIC_JOIN, ...session } = split.session as SessionSpec & { join?: Join };
  await setJoin(join);
  return { ...split, session, join };
}

export const adminHeaders = { "content-type": "application/json", "x-dev-role": "ADMIN" };

export let db: Db;
export let server: ReturnType<typeof createApp>;

/** What the runtime read or wrote (Store method names), in order (`forgetStoreCalls` empties it). */
export let storeCalls: string[] = [];

/** Records every Store call in `storeCalls`. */
export function recording(store: Store): Store {
  return new Proxy(store, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        storeCalls.push(String(prop));
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
}

/**
 * A (re)started server on the same database: empty memory. Draws are
 * predictable: `random` is 0 (a balanced tie goes to the first value) unless
 * a test sets it.
 */
export function restart(runtime: Partial<RuntimeOptions> = {}, options: Partial<AppOptions> = {}) {
  return createApp(db, {
    secret: "test-secret",
    runtime: { random: () => 0, ...runtime },
    wrapStore: recording,
    devMode: true,
    ...options,
  });
}

/** A (re)started server that has a login (a mock provider's): its coders can be offered to sign in. */
export function restartWithLogin() {
  const oidc = { issuer: ISSUER, clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, fetch: mockIssuer().fetch };
  return restart({}, { login: { oidc, publicUrl: "http://annotinder.test" } });
}

beforeEach(async () => {
  db = await emptyDb();
  await seed(db);
  server = restart();
  storeCalls = [];
  devices = new Map();
});

/**
 * Simulated browsers, by name: their cookies, and the link they were
 * opened with (a reload sends it again, like the client does from the URL).
 */
export let devices = new Map<string, { cookies: Map<string, string>; linkSecret: string | null }>();

/** A request from a device: sends its cookies and the client header, keeps cookies it is given. */
export async function send(
  name: string,
  path: string,
  init: RequestInit = {},
  headers: Record<string, string> = {},
  app = () => server,
) {
  let device = devices.get(name);
  if (!device) devices.set(name, (device = { cookies: new Map(), linkSecret: null }));
  const cookie = [...device.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  const res = await app().request(`/api/d/${DEMO_PUBLIC_ID}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      "x-annotinder": "1",
      ...(cookie ? { cookie } : {}),
      ...(init.headers as Record<string, string> | undefined),
      ...headers,
    },
  });
  for (const set of res.headers.getSetCookie()) {
    const [pair] = set.split(";");
    const at = pair.indexOf("=");
    device.cookies.set(pair.slice(0, at), pair.slice(at + 1));
  }
  return res;
}

/** A coder on device `name`, opened with `link` (`null`: the link the device was opened with before, if any). */
export function coder(name: string, linkSecret: string | null = "demo-secret", app = () => server) {
  if (!devices.has(name)) devices.set(name, { cookies: new Map(), linkSecret: null });
  const device = devices.get(name)!;
  if (linkSecret !== null) device.linkSecret = linkSecret;
  const call = (path: string, init?: RequestInit) =>
    send(name, path, init, device.linkSecret ? { "x-link-secret": device.linkSecret } : {}, app);
  return {
    session: async () => (await call("/session")).json() as Promise<SessionResponse>,
    next: async (loop = "loop_1") => {
      const res = await call(`/loop/${loop}/next`);
      expect(res.status).toBe(200);
      return ((await res.json()) as { units: CoderUnitResponse[] }).units[0] ?? null;
    },
    batch: async (count: number, loop = "loop_1") => {
      const res = await call(`/loop/${loop}/next?count=${count}`);
      expect(res.status).toBe(200);
      return ((await res.json()) as { units: CoderUnitResponse[] }).units;
    },
    /** `stop`: saved at that "Stop this unit" item of the loop (its index among the loop's stop items). */
    submit: (unitId: number, variables: Record<string, Partial<VariableValue>>, loop?: string, stop?: number) =>
      call("/variables/unit", { method: "POST", body: JSON.stringify({ unitId, loop, variables, stop }) }),
    call,
  };
}

/** A finished unit in the one-question design versions `redeploy` creates. */
export const sentiment = (code: string) => ({ sentiment: { done: true, values: [{ value: code }] } });
/** A finished unit in the seeded demo codebook: sentiment, plus its other loop questions skipped. */
export const demo = (code: string) => ({
  ...sentiment(code),
  is_news: { done: true, skip: true },
  topics: { done: true, skip: true },
  actors_and_issues: { done: true, skip: true },
  framing: { done: true, skip: true },
  usefulness: { done: true, skip: true },
});

export async function unitByExternalId(externalId: string): Promise<{ id: number }> {
  return (await query<{ id: number }>(db, "SELECT id FROM units WHERE external_id = $1", [externalId]))[0];
}

/** Live unit answers in the database, per unit and coder. */
export async function dbAnnotations() {
  const rows = await query<{
    unitId: number;
    sessionId: number;
    variable: string;
    value: VariableValue;
    designVersionId: number;
  }>(
    db,
    `SELECT unit_id AS "unitId", session_id AS "sessionId", variable, value, design_version_id AS "designVersionId"
     FROM annotation_values WHERE unit_id IS NOT NULL AND retired_at IS NULL ORDER BY unit_id, session_id`,
  );
  const byUnit = new Map<
    string,
    { unitId: number; sessionId: number; variables: Record<string, VariableValue>; designVersionIds: number[] }
  >();
  for (const row of rows) {
    const key = `${row.unitId}/${row.sessionId}`;
    if (!byUnit.has(key))
      byUnit.set(key, { unitId: row.unitId, sessionId: row.sessionId, variables: {}, designVersionIds: [] });
    byUnit.get(key)!.variables[row.variable] = row.value;
    byUnit.get(key)!.designVersionIds.push(row.designVersionId);
  }
  return [...byUnit.values()];
}

export const sentimentQuestion = {
  type: "question",
  name: "sentiment",
  variable: {
    type: "nominal",
    question: "?",
    options: [{ value: "positive" }, { value: "negative" }, { value: "neutral" }],
  },
};

/** The main loop's id in `redeploy`: the first of loop_1, loop_2, … that the other items' loops don't have. */
export function mainLoopId(extraItems: object[]): string {
  const taken = new Set(JSON.stringify(extraItems).match(/loop_\d+/g) ?? []);
  for (let n = 1; ; n++) if (!taken.has(`loop_${n}`)) return `loop_${n}`;
}

/**
 * Creates a design with the given unit_loop settings (by default with one
 * question, `sentiment`) and deploys it as a new version, with the way of
 * joining its Session item asks for (`setJoin`) and its distribution
 * (`withDistribution`; else a set per coder where coders sign in, and all
 * units where they join by the link). The coders who are in get units the
 * deployed way too (`moveCoders`). Returns the deployment response.
 */
export async function redeploy(
  { layout, ...loop }: { layout?: object } & Record<string, unknown>,
  extraItems: object[] = [],
): Promise<DeploymentResponse> {
  const mainLoop = {
    type: "unit_loop",
    id: mainLoopId(extraItems),
    label: "main_loop",
    units: {},
    // `layout`: the loop's layout item (first)
    children: [{ type: "layout", template: "", ...layout }, sentimentQuestion],
    ...loop,
  };
  // A Session item among them goes into `session` (docs/architecture.md §6)
  const { items, distribution } = withDistribution([...extraItems, mainLoop]);
  const { join, ...design } = await designFor(items);
  await setDistribution(distribution ?? { mode: join.signIn ? "own" : "all" });
  const res = await server.request("/api/study/1/design", {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({ note: "v2", ...design }),
  });
  expect(res.status).toBe(201);
  const codebook = (await res.json()) as { id: number };
  const deploy = await server.request("/api/study/1/deployment", {
    method: "PUT",
    headers: adminHeaders,
    body: JSON.stringify({ designVersionId: codebook.id, units: true }),
  });
  expect(deploy.status, await deploy.clone().text()).toBe(200);
  await moveCoders();
  return (await deploy.json()) as DeploymentResponse;
}

/**
 * Gives study 1's coders a way of getting units (`mode`; else the deployed
 * one; a set per coder only those who sign in): the tests run every way on
 * the one seeded study, so the coders it has follow each deploy.
 */
export async function moveCoders(mode?: string): Promise<void> {
  const to = mode === undefined ? `d.distribution->>'mode'` : `'${mode}'`;
  await query(
    db,
    `UPDATE coders c SET distribution = ${to} FROM deployments d
     WHERE d.study_id = c.study_id AND c.study_id = 1 AND ${to} <> 'mixed'
       AND (${to} <> 'own' OR c.joined_by IN ('invited', 'signup'))`,
  );
}

/** Deploys the draft units and sets with the deployed design version (docs/architecture.md §8.4). */
export async function deployDrafts(): Promise<DeploymentResponse> {
  const current = (await (await server.request("/api/study/1/deployment", { headers: adminHeaders })).json()) as {
    designVersionId: number;
  };
  const res = await server.request("/api/study/1/deployment", {
    method: "PUT",
    headers: adminHeaders,
    body: JSON.stringify({ designVersionId: current.designVersionId, units: true }),
  });
  expect(res.status, await res.clone().text()).toBe(200);
  return (await res.json()) as DeploymentResponse;
}

/** A unit of the draft: its external id and data. */
export async function draftUnit(id: number): Promise<{ externalId: string; data: UnitData }> {
  const [row] = await db
    .select({ externalId: units.externalId, data: unitDraftData(units.id) })
    .from(units)
    .where(eq(units.id, id));
  return row!;
}

/** Adds coders who sign in to study 1 by name (those there already stay as they are); `email`: what they sign in with (default name@example.org). */
export async function addCoders(coders: (string | { name: string; email?: string })[]): Promise<void> {
  const known = await coderIds();
  const fresh = coders
    .map((c) => (typeof c === "string" ? { name: c } : c))
    .map((c) => ({ name: c.name, email: c.email ?? (c.name.includes("@") ? c.name : `${c.name}@example.org`) }))
    .filter((c) => !(c.name in known));
  if (fresh.length === 0) return;
  const res = await server.request("/api/study/1/coders", {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({ coders: fresh }),
  });
  expect(res.status, await res.clone().text()).toBe(201);
}

/** Study 1's coders with their details (names, email addresses, participant ids). */
export async function codersWithDetails(): Promise<CoderResponse[]> {
  const res = await server.request("/api/study/1/coders?details=true", { headers: adminHeaders });
  return ((await res.json()) as { coders: CoderResponse[] }).coders;
}

/** The ids of study 1's coders with a name, by name. */
export async function coderIds(): Promise<Record<string, string>> {
  const all = await codersWithDetails();
  return Object.fromEntries(all.flatMap((c) => (c.name ? [[c.name, c.coder]] : [])));
}

/** The id of study 1's coder with this name. */
export async function coderId(name: string): Promise<string> {
  const id = (await coderIds())[name];
  if (id === undefined) throw new Error(`No coder named ${name}`);
  return id;
}

/** Study 1's coders' names (coders who sign in) or participant ids (coders who joined by the link), by id. */
export async function coderNames(): Promise<Record<string, string | null>> {
  return Object.fromEntries((await codersWithDetails()).map((c) => [c.coder, c.name ?? c.participantId ?? null]));
}

/** The secret of the study's link (the one not retired). */
export async function studyLink(): Promise<string> {
  const active = (await links()).filter((l) => !l.retiredAt);
  expect(active).toHaveLength(1);
  return active[0]!.secret;
}

/** Signs in device `device` with this email address (a coder's login). */
export async function signIn(device: string, email: string): Promise<void> {
  const user = await ensureUser(db, email);
  devices.set(device, {
    cookies: new Map([["annotinder_session", await createSession(db, user.id, CODER_LOGIN)]]),
    linkSecret: null,
  });
}

/** The coder named `name` on device `device` (default: their name): signed in with their address, on the study's link. */
export async function signedInCoder(name: string, device = name) {
  const email = (await codersWithDetails()).find((c) => c.name === name)?.email;
  if (!email) throw new Error(`No coder named ${name} with an email address`);
  await signIn(device, email);
  return coder(device, await studyLink());
}

/**
 * Adds a set to a column with a role, replacing a set of that name. Returns
 * its unit ids. A set of `coder_set` is a coder's, by name: added first as
 * a coder who signs in (with name@example.org, or the name if it is an
 * address), and named by their id.
 */
export async function createSet(name: string, externalIds: string[], group: string) {
  if (group === "coder_set") await addCoders([{ name, email: name.includes("@") ? name : `${name}@example.org` }]);
  const setName = group === "coder_set" ? await coderId(name) : name;
  const ids = await Promise.all(externalIds.map(async (e) => (await unitByExternalId(e)).id));
  const groups = (await (await server.request("/api/study/1/sets", { headers: adminHeaders })).json()) as {
    name: string;
    sets: { name: string }[];
  }[];
  const sets = (groups.find((g) => g.name === group)?.sets ?? []).filter((s) => s.name !== setName);
  const res = await server.request(`/api/study/1/sets/${group}`, {
    method: "PUT",
    headers: adminHeaders,
    body: JSON.stringify({ sets: [...sets, { name: setName, unitIds: ids }] }),
  });
  expect(res.status, await res.clone().text()).toBe(200);
  return ids;
}

/** A list of study 1 from the researcher API (`{ <items>: [...] }`): its items. */
export async function listOf(path: "coders" | "sessions" | "links" | "devices" | "design"): Promise<unknown[]> {
  const page = (await (await server.request(`/api/study/1/${path}`, { headers: adminHeaders })).json()) as Record<
    string,
    unknown[]
  >;
  return page[path === "design" ? "versions" : path]!;
}

/** The study's links. */
export async function links(): Promise<{ id: number; secret: string; retiredAt: string | null }[]> {
  return (await listOf("links")) as never;
}

let extraLinks = 0;
/** Another link to the study. Made directly: links come from the deployed design version, so a later deploy retires it. */
export async function link() {
  const secret = `extra-${++extraLinks}`;
  await query(db, "INSERT INTO links (study_id, label, secret) VALUES (1, 'x', $1)", [secret]);
  return secret;
}

/** The coder reached an experiment: its value. */
export async function reach(c: ReturnType<typeof coder>, name: string) {
  const res = await c.call(`/experiment/${name}`, { method: "POST" });
  expect(res.status).toBe(200);
  return ((await res.json()) as { value: VariableValue }).value.values ?? [];
}

/** A Session item (contracts SessionItemSchema). */
export const sessionItem = (extra: object) => ({ type: "session", ...extra });
/**
 * A Session item for coders who join by the link without signing in
 * (contracts `LinkJoin`; `extra`: its participant id parameter or most
 * coders); `divide`: the units are divided among the coders with these
 * numbers (the study's distribution, set by `redeploy`), at random unless
 * they say otherwise.
 */
export const joinByLink = (divide?: object, extra: object = {}) =>
  sessionItem({
    join: { signIn: false, ...extra },
    ...(divide ? { [DISTRIBUTION]: { mode: "divided", divide: { ...divide } } } : {}),
  });
/**
 * A Session item for coders who sign in with their email address;
 * `distribution`: other than a set per coder (`coder_set`); `signup`: who
 * may register themselves (contracts `CoderSignup`).
 */
export const joinSignedIn = (distribution?: object, signup?: object) =>
  sessionItem({
    join: { signIn: true, ...(signup ? { signup } : {}) },
    ...(distribution ? { [DISTRIBUTION]: distribution } : {}),
  });
/** Where `joinByLink` and `joinSignedIn` keep the distribution they ask for (`withDistribution`). */
const DISTRIBUTION = "__distribution";

/**
 * The items without the distribution their Session item asks for
 * (`joinByLink`, `joinSignedIn`), and that distribution; end items in a
 * branch (they go in one).
 */
export function withDistribution(items: object[]): { items: object[]; distribution?: Distribution } {
  const session = items.find((i) => (i as { type?: string }).type === "session") as Record<string, unknown> | undefined;
  const distribution = session?.[DISTRIBUTION] as Distribution | undefined;
  const stripped = items.map((raw) => {
    const it = raw as { type?: string } & Record<string, unknown>;
    if (it.type === "session") {
      const { [DISTRIBUTION]: _distribution, ...rest } = it;
      void _distribution;
      return rest;
    }
    if (it.type === "end") return { type: "branch", condition: { script: "true" }, children: [it] };
    return it;
  });
  return { items: stripped, distribution };
}

/**
 * Sets study 1's distribution (contracts `Distribution`): which units
 * coders get, applied by the next deploy. The tests run every way on the
 * one seeded study: its coders get a new one way first (`moveCoders`), as
 * if none were in. What saving does while coders are in has tests of its
 * own (coder.coderChanges.test.ts).
 */
export async function setDistribution(distribution: { mode: string }): Promise<void> {
  if (distribution.mode !== "mixed") await moveCoders(distribution.mode);
  const res = await server.request("/api/study/1/distribution", {
    method: "PUT",
    headers: adminHeaders,
    body: JSON.stringify({ distribution }),
  });
  expect(res.status, await res.clone().text()).toBe(200);
}

/** Device `name` quits its session: the session's deletion key. */
export async function quit(name: string, headers: Record<string, string> = {}): Promise<string> {
  const res = await send(name, "/quit", { method: "POST" }, headers);
  expect(res.status, await res.clone().text()).toBe(200);
  return ((await res.json()) as { deletionKey: string }).deletionKey;
}

/** Asks for the answers of the session with this deletion key to be deleted, from a device without a session. */
export function requestDeletion(key: string) {
  return send(`deletion ${key}`, "/deletion", { method: "POST", body: JSON.stringify({ key }) });
}

/** Runs the tests on this server from now on (a restart, or another process on the same database). */
export function useServer(app: ReturnType<typeof createApp>): void {
  server = app;
}

/** Forgets the store calls recorded so far. */
export function forgetStoreCalls(): void {
  storeCalls = [];
}

/** Items as the design format's blocks: each run of coder items (not the Study entry, not a unit loop) in a coder block. */
export function inBlocks<T>(items: readonly T[]): T[] {
  const out: T[] = [];
  let block: { type: "coder_block"; children: T[] } | null = null;
  for (const item of items) {
    const type = (item as { type?: unknown } | null)?.type;
    if (type === "session" || type === "unit_loop" || type === "coder_block") {
      out.push(item);
      block = null;
    } else {
      if (!block) {
        block = { type: "coder_block", children: [] };
        out.push(block as T);
      }
      block.children.push(item);
    }
  }
  return out;
}
