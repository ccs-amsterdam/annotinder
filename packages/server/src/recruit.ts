import { Hono } from "hono";
import { PublicStudyIdSchema, RECRUITER_SECRET_HEADER } from "@annotinder/contracts";
import type { Env, Server } from "./context.js";
import { HttpError } from "./shared/http.js";
import { recruiterStudy, recruiterView } from "./shared/recruiter.js";

// The recruiter page's data (contracts recruiter.ts), without sign-in: the
// study by its public id, the page by its secret (a header). Rate limited
// per address (app.ts); a wrong secret, a page turned off and an unknown or
// suspended study get the same 404.

const notFound = () => new HttpError(404, "Nothing here: open the address you were given", "not_found");

export function recruit(server: Server): Hono<Env> {
  const app = new Hono<Env>();
  app.get("/recruit/:publicId", async (c) => {
    const publicId = c.req.param("publicId");
    const secret = c.req.header(RECRUITER_SECRET_HEADER) ?? "";
    if (!PublicStudyIdSchema.safeParse(publicId).success || secret === "") throw notFound();
    const studyId = await recruiterStudy(server.db, publicId, secret);
    if (studyId === null) throw notFound();
    c.header("Cache-Control", "no-store");
    return c.json(await recruiterView(server.db, studyId));
  });
  return app;
}
