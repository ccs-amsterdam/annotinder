import type { Context } from "hono";
import type { CoderEvent } from "@annotinder/contracts";
import type { CoderEnv } from "./coder.js";
import type { Server } from "./context.js";
import { eventStream } from "./shared/eventStream.js";

// Live updates for coders (docs/api/coder.md "Live updates"): Server-Sent
// Events of one coding session (shared/coderEvents.ts,
// shared/eventStream.ts), for the coder the request is from (coder.ts
// `admitCoder`, as every coder request). Opening it is one request (one
// count against the rate limits). It ends when the client goes; the
// keep-alive shows a connection that died. Not in previews (coder.ts).

/** The coding session's events, for its coder. */
export function coderStream(server: Server, c: Context<CoderEnv>): Response {
  const studyId = c.get("runtime").studyId;
  const opened = server.coderEvents.open(studyId, c.get("coder").session.coder ?? "");
  return eventStream<CoderEvent>(c, {
    keepAliveMs: server.studyEvents.keepAliveMs,
    subscribe: (send) => opened.listen(send),
  });
}
