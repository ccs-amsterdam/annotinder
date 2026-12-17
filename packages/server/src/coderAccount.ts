import { Hono, type Context } from "hono";
import type { Env, Server } from "./context.js";
import { HttpError } from "./shared/http.js";
import { loginReader, withVerifiedEmail } from "./runtime/requestCoder.js";
import { requireClientHeader } from "./runtime/session.js";
import { coderStudies, signedInSessionsOf, unopenedStudies } from "./shared/coderStudies.js";
import { eq } from "drizzle-orm";
import { JoinRequestSchema, LeaveRequestSchema, TeamSettingsSchema, UserSettingsSchema } from "@annotinder/contracts";
import { checkJoin, join } from "./shared/joining.js";
import { leaveStudy, setDetailsShown, teamOverview } from "./shared/teamStudies.js";
import { rateLimit } from "./shared/rateLimit.js";
import { users } from "./db/schema/index.js";
import { parseJson } from "./shared/request.js";

/**
 * Coder routes outside a deployment (`/api/coder`, contracts
 * `coderAccountEndpoints`): the studies of a logged-in coder who signs in,
 * on any device: their sessions (docs/coder-identity.md §5), and the
 * studies they can start but haven't opened; joining a team's study, its
 * team studies and connections. The session of a coder who joined by the
 * link is found by device only (`/summary`).
 */
export function coderAccount(server: Server): Hono<Env> {
  const app = new Hono<Env>();
  const SETTINGS = "keep your settings on every device";
  /** The logged-in person; without a login, 401 with what logging in is `needed` for. */
  const loggedIn = async (c: Context<Env>, needed: string) => {
    requireClientHeader(c);
    const user = (await loginReader(server, c)?.()) ?? null;
    if (!user) throw new HttpError(401, `Log in to ${needed}`, "auth_required");
    return user;
  };
  app.get("/coder/sessions", async (c) => {
    const user = withVerifiedEmail(server, await loggedIn(c, "see your studies on other devices"));
    if (!user) return c.json([]);
    const sessions = await coderStudies(server.db, signedInSessionsOf(user.id));
    return c.json([...sessions, ...(await unopenedStudies(server.db, user.id))]);
  });
  // The join screen of a team's study, and joining it (docs/coder-identity.md §5)
  // A login whose address isn't confirmed (any more) signs in as no one here (docs/coder-identity.md §5)
  const verified = async (c: Context<Env>, what: string) => {
    const user = withVerifiedEmail(server, await loggedIn(c, what));
    if (!user) throw new HttpError(403, "Your login's email address isn't verified", "email_not_allowed");
    return user;
  };
  app.post("/coder/join/check", rateLimit(server.rateLimiter, "claim"), async (c) => {
    const user = await verified(c, "join the study");
    return c.json(await checkJoin(server.db, await parseJson(c, JoinRequestSchema), user));
  });
  app.post("/coder/join", rateLimit(server.rateLimiter, "claim"), async (c) => {
    const user = await verified(c, "join the study");
    const body = await parseJson(c, JoinRequestSchema);
    return c.json(await server.db.transaction((tx) => join(tx, body, user)));
  });
  // The coder's team studies, connections and who sees their details
  const TEAM = "see your team studies";
  app.get("/coder/team", async (c) => {
    const user = await verified(c, TEAM);
    return c.json(await teamOverview(server.db, user.id));
  });
  app.post("/coder/team/:deployment/leave", async (c) => {
    const user = await verified(c, TEAM);
    const { deleteData } = await parseJson(c, LeaveRequestSchema);
    const deployment = c.req.param("deployment");
    const studyId = await server.db.transaction((tx) => leaveStudy(tx, user.id, deployment, deleteData));
    server.studyEvents.coderActivity(studyId);
    return c.body(null, 204);
  });
  app.put("/coder/team/settings", async (c) => {
    const user = await verified(c, TEAM);
    const body = await parseJson(c, TeamSettingsSchema);
    await setDetailsShown(server.db, user.id, body.detailsShown);
    return c.json(body);
  });
  // The logged-in person's own settings (theme, keys): on every device
  app.get("/coder/settings", async (c) => {
    const user = await loggedIn(c, SETTINGS);
    const [row] = await server.db.select({ settings: users.settings }).from(users).where(eq(users.id, user.id));
    return c.json(row?.settings ?? {});
  });
  app.put("/coder/settings", async (c) => {
    const user = await loggedIn(c, SETTINGS);
    const body = await parseJson(c, UserSettingsSchema);
    await server.db.update(users).set({ settings: body }).where(eq(users.id, user.id));
    return c.json(body);
  });
  return app;
}
