import type { Context } from "hono";
import { and, desc, eq, lt, or, sql } from "drizzle-orm";
import type { StudyChangeWhat, StudyHistory } from "@annotinder/contracts";
import type { Env } from "../context.js";
import type { Db } from "../db/index.js";
import { apiKeys, oauthClients, studyChanges, users } from "../db/schema/index.js";

// The study's history (docs/architecture.md "The study's history"): who
// changed what in a study, and how. One place writes it: the middleware
// that sees every study write that succeeded (researcher/events.ts), with
// the action named by the route (`ROUTE_CHANGES`). A handler that knows
// more says so (`noteChange`): counts, what a request that may do several
// things did, or the new study of a request outside `/study/:studyId`.
// Details are counts and ids, never content: no unit texts, names or email
// addresses.

/** What a study write changed, as its handler says (`noteChange`). */
export interface StudyChangeNote {
  what: StudyChangeWhat;
  details?: Record<string, unknown>;
  /** The study, for a request outside `/study/:studyId` (a new study). */
  studyId?: number;
}

/** Records what the request changed (several calls: several entries), instead of what its route says. */
export function noteChange(
  c: Context<Env>,
  what: StudyChangeWhat,
  details?: Record<string, unknown>,
  studyId?: number,
) {
  c.set("studyChanges", [...(c.get("studyChanges") ?? []), { what, ...(details ? { details } : {}), studyId }]);
}

/** The request changed nothing worth a history entry (e.g. settings sent as they were). */
export function noteNoChange(c: Context<Env>) {
  c.set("studyChanges", c.get("studyChanges") ?? []);
}

/** A route's action, by method and path under `/study/:studyId`; null: no entry (it changes nothing, or the study is gone). */
type RouteChange = [
  method: string,
  path: RegExp,
  what: StudyChangeWhat | null,
  details?: (m: RegExpExecArray) => Record<string, unknown>,
];

const id = (key: string) => (m: RegExpExecArray) => ({ [key]: Number(m[1]) });
const name = (key: string) => (m: RegExpExecArray) => ({ [key]: decodeURIComponent(m[1]!) });

const ROUTE_CHANGES: RouteChange[] = [
  ["PUT", /^$/, "settings_changed"],
  ["DELETE", /^$/, null],
  ["POST", /^\/copy$/, null],
  ["PUT", /^\/users$/, "team_changed"],
  ["PUT", /^\/key-settings$/, null],
  ["POST", /^\/design$/, "design_version_created"],
  ["PUT", /^\/design\/(\d+)$/, "design_saved", id("designVersionId")],
  ["DELETE", /^\/design\/(\d+)$/, "design_version_deleted", id("designVersionId")],
  ["POST", /^\/units$/, "units_uploaded"],
  ["PUT", /^\/units\/fields$/, "unit_fields_changed"],
  ["DELETE", /^\/units\/(\d+)$/, "unit_deleted", id("unitId")],
  ["PUT", /^\/sets\/([^/]+)$/, "sets_changed", name("group")],
  ["POST", /^\/sets\/([^/]+)\/(from-column|divide)$/, "sets_changed", name("group")],
  ["DELETE", /^\/sets\/([^/]+)$/, "sets_deleted", name("group")],
  ["PUT", /^\/distribution$/, "distribution_changed"],
  ["POST", /^\/coders$/, "coders_added"],
  ["POST", /^\/coders\/update$/, "coder_changed"],
  ["POST", /^\/coders\/(assign|assignments)$/, "sets_changed", () => ({ group: "coder_set" })],
  ["POST", /^\/coders\/delete$/, "coders_deleted"],
  ["POST", /^\/coders\/deletions\/search$/, null],
  ["PATCH", /^\/coders\/([^/]+)$/, "coder_changed", (m) => ({ coder: m[1] })],
  ["POST", /^\/coders\/([^/]+)\/claim-link$/, "claim_link_made", (m) => ({ coder: m[1] })],
  ["POST", /^\/sessions\/(\d+)\/deletion-request\/postpone$/, "deletion_postponed", id("sessionId")],
  ["POST", /^\/links\/(\d+)\/revoke$/, "link_revoked", id("linkId")],
  ["POST", /^\/links\/(\d+)\/reopen$/, "link_reopened", id("linkId")],
  ["POST", /^\/links\/(\d+)\/secret$/, "link_secret_changed", id("linkId")],
  ["POST", /^\/recruiter$/, "recruiter_page_made"],
  ["POST", /^\/recruiter\/secret$/, "recruiter_page_renewed"],
  ["DELETE", /^\/recruiter$/, "recruiter_page_off"],
  ["PUT", /^\/deployment$/, "deployment_changed"],
  ["POST", /^\/deployment\/(check|preview)$/, null],
  ["POST", /^\/results\/export$/, null],
  ["POST", /^\/annotations\/reset$/, "answers_reset"],
  [".", /^\/presence$/, null],
];

/** What a write to `/study/:studyId<path>` changed by its route; an unknown route: `changed`, by its method and path. */
function routeChange(method: string, path: string): StudyChangeNote | null {
  for (const [m, pattern, what, details] of ROUTE_CHANGES) {
    const match = (m === "." || m === method) && pattern.exec(path);
    if (match) return what && { what, ...(details ? { details: details(match) } : {}) };
  }
  return { what: "changed", details: { request: `${method} ${path.replace(/\/\d+(?=\/|$)/g, "/:id")}` } };
}

/**
 * Records what a write that succeeded changed in the study of its path
 * (`studyId`, `path`: under `/study/:studyId`; none: a request outside, such
 * as creating a study, records only what its handler noted). Returns the
 * studies whose history got an entry.
 */
export async function recordStudyChanges(
  db: Db,
  c: Context<Env>,
  at: { studyId: number; path: string } | null,
): Promise<number[]> {
  const researcher = c.get("researcher");
  if (!researcher) return [];
  const noted = c.get("studyChanges");
  const route = at && !noted ? routeChange(c.req.method, at.path) : null;
  const notes = noted ?? (route ? [route] : []);
  const rows = notes.flatMap((note) => {
    const studyId = note.studyId ?? at?.studyId;
    return studyId === undefined
      ? []
      : [
          {
            studyId,
            userId: researcher.userId,
            via: researcher.via,
            apiKeyId: researcher.keyId ?? null,
            what: note.what,
            details: note.details ?? {},
          },
        ];
  });
  if (rows.length > 0) await db.insert(studyChanges).values(rows);
  return [...new Set(rows.map((row) => row.studyId))];
}

/** A page of the study's history, newest first (by time, then id): before the entry `before`, if given. */
export async function studyHistory(
  db: Db,
  studyId: number,
  { before, limit }: { before?: number; limit: number },
): Promise<StudyHistory> {
  const cursor = before
    ? db
        .select({ at: studyChanges.at })
        .from(studyChanges)
        .where(and(eq(studyChanges.id, before), eq(studyChanges.studyId, studyId)))
    : null;
  const rows = await db
    .select({
      id: studyChanges.id,
      at: studyChanges.at,
      what: studyChanges.what,
      by: sql<string | null>`COALESCE(${users.name}, ${users.email})`,
      via: studyChanges.via,
      keyName: sql<string | null>`COALESCE(${oauthClients.name}, ${apiKeys.label})`,
      details: studyChanges.details,
    })
    .from(studyChanges)
    .leftJoin(users, eq(users.id, studyChanges.userId))
    .leftJoin(apiKeys, eq(apiKeys.id, studyChanges.apiKeyId))
    .leftJoin(oauthClients, eq(oauthClients.clientId, apiKeys.clientId))
    .where(
      and(
        eq(studyChanges.studyId, studyId),
        cursor
          ? or(
              lt(studyChanges.at, sql`(${cursor})`),
              and(eq(studyChanges.at, sql`(${cursor})`), lt(studyChanges.id, before!)),
            )
          : undefined,
      ),
    )
    .orderBy(desc(studyChanges.at), desc(studyChanges.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  return { changes: page, ...(rows.length > limit ? { next: page[page.length - 1]!.id } : {}) };
}
