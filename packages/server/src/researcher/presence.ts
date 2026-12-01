import { Hono } from "hono";
import { PresenceWriteSchema } from "@annotinder/contracts";
import type { Env, Server } from "../context.js";
import { parseJson } from "../shared/request.js";
import { requireStudyUser, webOnly } from "./auth.js";

// Presence (docs/api/researcher.md "reportPresence"; shared/presence.ts):
// a researcher at work on a page of the study, from the web client only (no
// API keys, no MCP). Not activity of the login session (researcher/auth.ts):
// the client sends it on the user's input, as it reports their activity.

export function presence(server: Server): Hono<Env> {
  const app = new Hono<Env>();
  // No key scope: keys are refused anyway (`not_with_api_key`)
  const reader = requireStudyUser(server, "READ", []);

  app.post("/study/:studyId/presence", reader, webOnly, async (c) => {
    const { page } = await parseJson(c, PresenceWriteSchema);
    const { userId, name, email } = c.get("researcher");
    server.presence.here(c.get("studyId"), { id: userId, name: name ?? email }, page);
    return c.body(null, 204);
  });

  app.delete("/study/:studyId/presence", reader, webOnly, (c) => {
    server.presence.left(c.get("studyId"), c.get("researcher").userId);
    return c.body(null, 204);
  });

  return app;
}
