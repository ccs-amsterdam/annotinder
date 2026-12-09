import { Hono, type Context } from "hono";
import type { Env, Server } from "./context.js";
import { HttpError } from "./shared/http.js";
import { loginReader, withVerifiedEmail } from "./runtime/requestCoder.js";
import { requireClientHeader } from "./runtime/session.js";
import { coderStudies, unopenedStudies } from "./shared/coderStudies.js";
import { eq, sql } from "drizzle-orm";
import { UserSettingsSchema } from "@annotinder/contracts";
import { coderSessions, users } from "./db/schema/index.js";
import { parseJson } from "./shared/request.js";

/**
 * Coder routes outside a deployment (`/api/coder`, contracts
 * `coderAccountEndpoints`): a logged-in coder's studies on any device, the
 * sessions their login's email is linked to (docs/coder-identity.md §5), and
 * the studies they have units in as an expert coder but haven't opened.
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
    const sessions = await coderStudies(server.db, sql`lower(${coderSessions.email}) = lower(${user.email})`);
    return c.json([...sessions, ...(await unopenedStudies(server.db, user.email))]);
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
