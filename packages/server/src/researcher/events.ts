import { setTimeout as sleep } from "node:timers/promises";
import { Hono, type MiddlewareHandler } from "hono";
import type { StudyEvent } from "@annotinder/contracts";
import { streamSSE, type SSEStreamingApi } from "hono/streaming";
import type { Server, Env } from "../context.js";
import { HttpError } from "../shared/http.js";
import { changedTopics } from "../shared/studyEvents.js";
import { changeVia, recordStudyChanges } from "../shared/studyChanges.js";
import { requireStudyUser, stillStudyUser } from "./auth.js";

// Live updates (docs/api/researcher.md "Live updates"): Server-Sent Events of
// one study (shared/studyEvents.ts). Opening the stream is one request (one
// count against the rate limits); it is not activity of a login session
// (a GET). A comment every `keepAliveMs` keeps proxies from closing it (Cloudflare:
// after 100 s idle); before each, the credentials are checked again: the stream
// ends once the login session ended, the key was revoked or the role is gone.
// It starts with who else is present (shared/presence.ts), and sends that
// again whenever it changes: never the stream's own user.

/** The most streams one user has open at once (tabs, browsers, scripts). */
export const MAX_STREAMS_PER_USER = 10;
/** How long a client waits before connecting again (the `retry:` hint, ms). */
const RETRY_MS = 5000;

export function events(server: Server): Hono<Env> {
  const app = new Hono<Env>();
  const open = new Map<number, number>();

  app.get("/study/:studyId/events", requireStudyUser(server, "READ"), (c) => {
    const { userId } = c.get("researcher");
    const count = open.get(userId) ?? 0;
    if (count >= MAX_STREAMS_PER_USER)
      throw new HttpError(429, "Too many live update streams: close some of this study's pages", "too_many_streams");
    open.set(userId, count + 1);
    // Nginx and the like: don't hold the events back
    c.header("X-Accel-Buffering", "no");
    return streamSSE(c, async (stream) => {
      try {
        const studyId = c.get("studyId");
        await follow(server, { studyId, userId }, stream, c.req.raw.signal, () => stillStudyUser(server, c, studyId));
      } finally {
        const left = (open.get(userId) ?? 1) - 1;
        if (left > 0) open.set(userId, left);
        else open.delete(userId);
      }
    });
  });

  return app;
}

/** An event as this stream's user gets it: presence without themselves. */
const forUser = (event: StudyEvent, userId: number): StudyEvent =>
  event.type === "presence" ? { ...event, who: event.who.filter((p) => p.user !== userId) } : event;

/**
 * Sends the study's events, starting with who is present, until the client
 * goes (`request` aborts) or `allowed` says no more.
 */
async function follow(
  server: Server,
  { studyId, userId }: { studyId: number; userId: number },
  stream: SSEStreamingApi,
  request: AbortSignal,
  allowed: () => Promise<boolean>,
) {
  const gone = new AbortController();
  stream.onAbort(() => gone.abort());
  request.addEventListener("abort", () => gone.abort());
  const send = (event: StudyEvent) =>
    stream.writeSSE({ event: event.type, data: JSON.stringify(forUser(event, userId)) });
  const unsubscribe = server.studyEvents.subscribe(studyId, (event) => void send(event));
  try {
    await stream.write(`retry: ${RETRY_MS}\n\n`);
    await send({ type: "presence", who: server.presence.who(studyId) });
    while (!gone.signal.aborted) {
      await sleep(server.studyEvents.keepAliveMs, undefined, { signal: gone.signal }).catch(() => {});
      if (gone.signal.aborted || !(await allowed())) return;
      await stream.write(": keep-alive\n\n");
    }
  } finally {
    unsubscribe();
  }
}

const STUDY_PATH = /^\/api\/study\/(\d+)(\/.*)?$/;
const WRITES = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * Middleware for the researcher API: after a write that succeeded, records
 * what it changed in the study's history (shared/studyChanges.ts), and
 * tells the study's listeners what changed, by its path
 * (shared/studyEvents.ts `changedTopics`), and `history` when it got an
 * entry. Writes from the web client, API keys and AI assistants through
 * the MCP endpoint (mcp/: its calls come through here) alike.
 */
export function publishStudyChanges(server: Server): MiddlewareHandler<Env> {
  return async (c, next) => {
    await next();
    if (!WRITES.has(c.req.method) || c.res.status < 200 || c.res.status >= 300) return;
    const study = STUDY_PATH.exec(c.req.path);
    const at = study ? { studyId: Number(study[1]), path: study[2] ?? "" } : null;
    // The change is made: a history that can't be written is logged, not answered as an error
    const recorded = await recordStudyChanges(server.db, c, at).catch((error: unknown): number[] => {
      console.error(`Recording a study change failed in request ${c.get("requestId")}`, error);
      return [];
    });
    if (!at) return;
    const topics = changedTopics(at.path);
    const history = recorded.includes(at.studyId) && !topics.includes("history") ? ["history" as const] : [];
    server.studyEvents.publish(at.studyId, [...topics, ...history], changeVia(c.get("researcher")?.via));
  };
}
