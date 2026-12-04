import { Hono, type Context } from "hono";
import {
  AI_CONSENT_LEVELS,
  AI_CONSENT_STATEMENTS,
  AI_LEVELS,
  STUDY_KEY_SCOPES,
  StudyKeySettingsWriteSchema,
  aiPolicyOf,
  aiScopesOf,
  consentsOf,
  type AiConsentLevel,
  type AiPolicy,
  type SecurityEvent,
  type StudyKeySettings,
} from "@annotinder/contracts";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Db } from "../db/index.js";
import { studies, studyAiConsents, users } from "../db/schema/index.js";
import type { Server, Env } from "../context.js";
import { HttpError } from "../shared/http.js";
import { checkSensitive, requireStudyUser, webOnly } from "./auth.js";
import { studyApiKeys } from "../shared/accounts.js";
import { parseJson } from "../shared/request.js";
import { securityLog } from "../shared/securityLog.js";
import { recordedAddress } from "../shared/clientAddress.js";
import { noteChange, noteNoChange } from "../shared/studyChanges.js";

// Keys in a study (docs/security.md "Keys"): the keys that reach it, and
// what its ADMINs let keys do in it: the scopes API keys may use at most
// (`key_scopes`), and the AI policy for MCP keys (AI applications): a level
// and data settings (contracts aiPolicy.ts, stored as `ai_scopes`). A setting
// that can affect coders or expose data (deploying, reading answers or unit
// data) needs an ADMIN's statement (`AI_CONSENT_STATEMENTS`; who and when are
// recorded in `study_ai_consents`) and is a sensitive action (step-up), as
// is letting API keys use more scopes; narrowing is not. Changing them is
// for web sessions only.

/** A study's key settings, with who gave its AI consents. */
async function keySettings(db: Db, studyId: number): Promise<StudyKeySettings> {
  const [row] = await db
    .select({ keyScopes: studies.keyScopes, aiScopes: studies.aiScopes })
    .from(studies)
    .where(eq(studies.id, studyId));
  const consents = await db
    .select({ level: studyAiConsents.level, at: studyAiConsents.at, by: users.email })
    .from(studyAiConsents)
    .leftJoin(users, eq(users.id, studyAiConsents.userId))
    .where(eq(studyAiConsents.studyId, studyId))
    .orderBy(asc(studyAiConsents.at));
  return {
    keyScopes: row!.keyScopes,
    ai: aiPolicyOf(row!.aiScopes),
    aiConsents: consents.sort((a, b) => AI_CONSENT_LEVELS.indexOf(a.level) - AI_CONSENT_LEVELS.indexOf(b.level)),
  };
}

export function studyKeys(server: Server): Hono<Env> {
  const { db } = server;
  const app = new Hono<Env>();

  /** Records a security event of the ADMIN about this study. */
  const log = (c: Context<Env>, event: SecurityEvent, details: Record<string, unknown>) =>
    securityLog(
      db,
      c.get("researcher").userId,
      event,
      { studyId: c.get("studyId"), ...details },
      recordedAddress(c, server.trustProxy),
    );

  // The keys that reach this study (scripts, AI applications): who has them and what they allow
  app.get("/study/:studyId/keys", requireStudyUser(server, "ADMIN"), async (c) =>
    c.json(await studyApiKeys(db, c.get("studyId"), server.keyUsage)),
  );

  app.get("/study/:studyId/key-settings", requireStudyUser(server, "ADMIN"), async (c) =>
    c.json(await keySettings(db, c.get("studyId"))),
  );

  app.put("/study/:studyId/key-settings", requireStudyUser(server, "ADMIN"), webOnly, async (c) => {
    const body = await parseJson(c, StudyKeySettingsWriteSchema);
    const studyId = c.get("studyId");
    const { userId } = c.get("researcher");
    noteNoChange(c);
    const before = await keySettings(db, studyId);

    // The AI policy: the settings that need a statement turned on (each confirmed) and off
    const policy = body.ai;
    const scopesBefore = aiScopesOf(before.ai);
    const aiScopes = policy && aiScopesOf(policy);
    const changed = aiScopes !== undefined && aiScopes.join() !== scopesBefore.join();
    const consentsBefore = consentsOf(before.ai);
    const consentsAfter = policy ? consentsOf(policy) : consentsBefore;
    const consented = consentsAfter.filter((l) => !consentsBefore.includes(l));
    const dropped = consentsBefore.filter((l) => !consentsAfter.includes(l));
    const unconfirmed = consented.filter((l) => !body.confirmed?.includes(l));
    if (unconfirmed.length)
      throw new HttpError(
        400,
        `Allowing this needs its statement confirmed: ${unconfirmed.join(", ")}`,
        "statement_required",
      );
    // Letting AI deploy or read data, and letting API keys do more, are sensitive (before anything changes)
    const keyScopes = body.keyScopes && STUDY_KEY_SCOPES.filter((s) => body.keyScopes!.includes(s));
    const widened = keyScopes?.some((s) => !before.keyScopes.includes(s)) ?? false;
    if (consented.length || widened) await checkSensitive(server, c.get("researcher"));

    if (keyScopes && keyScopes.join() !== before.keyScopes.join()) {
      await db.update(studies).set({ keyScopes }).where(eq(studies.id, studyId));
      await log(c, "study_key_scopes_changed", { keyScopes, before: before.keyScopes });
      noteChange(c, "key_scopes_changed", { scopes: keyScopes, before: before.keyScopes });
    }

    if (policy && changed) {
      await db.transaction(async (tx) => {
        await tx.update(studies).set({ aiScopes }).where(eq(studies.id, studyId));
        if (dropped.length)
          await tx
            .delete(studyAiConsents)
            .where(and(eq(studyAiConsents.studyId, studyId), inArray(studyAiConsents.level, dropped)));
        if (consented.length)
          await tx
            .insert(studyAiConsents)
            .values(consented.map((level: AiConsentLevel) => ({ studyId, level, userId })))
            .onConflictDoNothing();
      });
      // Each setting turned on or off: the level's tiers (design, deploy), then the data settings
      const settingsOf = (p: AiPolicy) => [...AI_LEVELS.slice(1, AI_LEVELS.indexOf(p.level) + 1), ...p.data];
      const on = settingsOf(before.ai);
      const after = settingsOf(policy);
      for (const level of after.filter((s) => !on.includes(s))) {
        const statement = consented.includes(level as AiConsentLevel)
          ? { statement: AI_CONSENT_STATEMENTS[level as AiConsentLevel] }
          : {};
        await log(c, "ai_access_allowed", { level, ...statement });
        noteChange(c, "ai_access_allowed", { level });
      }
      // Off: the other way round (the data, then deploying, then designing)
      for (const level of on.filter((s) => !after.includes(s)).reverse()) {
        await log(c, "ai_access_disallowed", { level });
        noteChange(c, "ai_access_withdrawn", { level });
      }
    }
    return c.json(await keySettings(db, studyId));
  });

  return app;
}
