import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { recruiterPages } from "../db/schema/index.js";
import type { Server, Env } from "../context.js";
import { requireStudyUser, type ScopeNeed } from "./auth.js";
import { studyCoderKind } from "../shared/coderKind.js";
import { HttpError } from "../shared/http.js";
import { newLinkSecret } from "../shared/links.js";
import { toRecruiterPage } from "../shared/recruiter.js";
import { noteNoChange } from "../shared/studyChanges.js";

// A crowd study's recruiter page (contracts recruiter.ts): made, given a new
// secret, turned off. Who may manage the study's link may manage it.

const MANAGE: ScopeNeed = ["studies:write", "results:read"];

export function recruiter(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();
  const pageOf = (studyId: number) => db.select().from(recruiterPages).where(eq(recruiterPages.studyId, studyId));

  app.get("/study/:studyId/recruiter", requireStudyUser(server, "WRITE", "results:read"), async (c) => {
    const [row] = await pageOf(c.get("studyId"));
    return c.json(row ? toRecruiterPage(row) : null);
  });

  // Only for a crowd; a page that exists stays as it is
  app.post("/study/:studyId/recruiter", requireStudyUser(server, "WRITE", MANAGE), async (c) => {
    const studyId = c.get("studyId");
    if ((await studyCoderKind(db, studyId)) !== "crowd")
      throw new HttpError(409, "A recruiter page is for a study a crowd codes", "not_crowd");
    const [made] = await db
      .insert(recruiterPages)
      .values({ studyId, secret: newLinkSecret() })
      .onConflictDoNothing()
      .returning();
    if (!made) noteNoChange(c);
    const [row] = made ? [made] : await pageOf(studyId);
    return c.json(toRecruiterPage(row!));
  });

  // The old address stops working
  app.post("/study/:studyId/recruiter/secret", requireStudyUser(server, "WRITE", MANAGE), async (c) => {
    const [row] = await db
      .update(recruiterPages)
      .set({ secret: newLinkSecret() })
      .where(eq(recruiterPages.studyId, c.get("studyId")))
      .returning();
    if (!row) throw new HttpError(404, "This study has no recruiter page");
    return c.json(toRecruiterPage(row));
  });

  app.delete("/study/:studyId/recruiter", requireStudyUser(server, "WRITE", MANAGE), async (c) => {
    const [gone] = await db
      .delete(recruiterPages)
      .where(eq(recruiterPages.studyId, c.get("studyId")))
      .returning({ studyId: recruiterPages.studyId });
    if (!gone) noteNoChange(c);
    return c.body(null, 204);
  });

  return app;
}
