import { Hono } from "hono";
import {
  API_SCOPES,
  AI_RESULTS_STATEMENT,
  StudyKeySettingsWriteSchema,
  type SecurityEvent,
  type StudyKeySettings,
} from "@annotinder/contracts";
import { eq, sql } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { studies, users } from "../db/schema/index.js";
import type { Server, Env } from "../context.js";
import { requireStudyUser, webOnly } from "./auth.js";
import { studyApiKeys } from "../shared/accounts.js";
import { parseJson } from "../shared/request.js";
import { securityLog } from "../shared/securityLog.js";
import { recordedAddress } from "../shared/clientAddress.js";
import { noteChange, noteNoChange } from "../shared/studyChanges.js";

// Keys in a study (docs/security.md "Keys"): the keys that reach it, and
// what its ADMINs let keys do in it: the scopes keys may use at most, and
// whether MCP keys (AI applications) may read its data, which an ADMIN
// allows by confirming `AI_RESULTS_STATEMENT` (who and when are recorded).
// Changing them is for web sessions only.

/** A study's key settings, with who allowed AI access to its data. */
async function keySettings(db: Db, studyId: number): Promise<StudyKeySettings> {
  const [row] = await db
    .select({ keyScopes: studies.keyScopes, at: studies.aiResultsConsentAt, by: users.email })
    .from(studies)
    .leftJoin(users, eq(users.id, studies.aiResultsConsentBy))
    .where(eq(studies.id, studyId));
  return { keyScopes: row!.keyScopes, aiResults: row!.at ? { at: row!.at, by: row!.by } : null };
}

export function studyKeys(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  // The keys that reach this study (scripts, AI applications): who has them and what they allow
  app.get("/study/:studyId/keys", requireStudyUser(server, "ADMIN"), async (c) => {
    await server.keyUsage.flush();
    return c.json(await studyApiKeys(db, c.get("studyId")));
  });

  app.get("/study/:studyId/key-settings", requireStudyUser(server, "ADMIN"), async (c) =>
    c.json(await keySettings(db, c.get("studyId"))),
  );

  app.put("/study/:studyId/key-settings", requireStudyUser(server, "ADMIN"), webOnly, async (c) => {
    const body = await parseJson(c, StudyKeySettingsWriteSchema);
    const studyId = c.get("studyId");
    const { userId } = c.get("researcher");
    const address = recordedAddress(c, server.trustProxy);
    const log = (event: SecurityEvent, details: Record<string, unknown>) =>
      securityLog(db, userId, event, { studyId, ...details }, address);
    noteNoChange(c);
    const before = await keySettings(db, studyId);
    const keyScopes = body.keyScopes && API_SCOPES.filter((s) => body.keyScopes!.includes(s));
    if (keyScopes && keyScopes.join() !== before.keyScopes.join()) {
      await db.update(studies).set({ keyScopes }).where(eq(studies.id, studyId));
      await log("study_key_scopes_changed", { keyScopes, before: before.keyScopes });
      noteChange(c, "key_scopes_changed", { scopes: keyScopes, before: before.keyScopes });
    }
    // Allowing keeps the first record; turning it off clears it
    if (body.aiResults === true && !before.aiResults) {
      await db
        .update(studies)
        .set({ aiResultsConsentAt: sql`now()`, aiResultsConsentBy: userId })
        .where(eq(studies.id, studyId));
      await log("ai_results_allowed", { statement: AI_RESULTS_STATEMENT });
      noteChange(c, "ai_access_allowed");
    }
    if (body.aiResults === false && before.aiResults) {
      await db
        .update(studies)
        .set({ aiResultsConsentAt: null, aiResultsConsentBy: null })
        .where(eq(studies.id, studyId));
      await log("ai_results_disallowed", {});
      noteChange(c, "ai_access_withdrawn");
    }
    return c.json(await keySettings(db, studyId));
  });

  return app;
}
