import { beforeEach, describe, expect, it } from "vitest";
import type { StudySecurity } from "@annotinder/contracts";
import type { Db } from "../db/index.js";
import { createApp } from "../app.js";
import { createApiKey, ensureUser } from "../shared/accounts.js";
import { emptyDb } from "./testDb.js";
import { createStudy, researcher } from "./oauthFlow.js";

// What a study's sensitive actions need (docs/security.md "Step-up"): its
// own security, chosen when it is made and changed by its ADMINs.

let db: Db;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  db = await emptyDb();
  app = createApp(db);
});

const STEP_UP: StudySecurity = { stepUp: true, secondFactor: false };
const SECOND_FACTOR: StudySecurity = { stepUp: false, secondFactor: true };
const OFF: StudySecurity = { stepUp: false, secondFactor: false };

/** Exporting the study: a sensitive action. */
const exportStudy = (headers: Record<string, string>, studyId: number) =>
  app.request(`/api/study/${studyId}/export`, { headers });

const putStudy = (headers: Record<string, string>, studyId: number, body: object) =>
  app.request(`/api/study/${studyId}`, { method: "PUT", headers, body: JSON.stringify({ name: "Pilot", ...body }) });

const codeOf = async (res: Response) => ((await res.json()) as { code?: string }).code;

describe("a study's security", () => {
  it("is off for a new study: a sensitive action needs a web session, not a recent login", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane);
    const study = await (await app.request(`/api/study/${studyId}`, { headers: jane })).json();
    expect(study).toMatchObject({ security: OFF });

    const stale = await researcher(db, "jane@uni.nl", { stale: true, mfa: false });
    expect((await exportStudy(stale, studyId)).status).toBe(200);
    // API keys never do sensitive actions
    const key = await createApiKey(db, (await ensureUser(db, "jane@uni.nl")).id, {
      label: "script",
      scopes: ["studies:read", "studies:write", "results:read"],
    });
    const byKey = await exportStudy({ authorization: `Bearer ${key.key}` }, studyId);
    expect(await codeOf(byKey)).toBe("not_with_api_key");
  });

  it("with step-up: a sensitive action needs a recent login", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane, "Pilot", { security: STEP_UP });
    const stale = await researcher(db, "jane@uni.nl", { stale: true });
    const refused = await exportStudy(stale, studyId);
    expect(refused.status).toBe(403);
    expect(await codeOf(refused)).toBe("step_up_required");
    expect((await exportStudy(jane, studyId)).status).toBe(200);
  });

  it("with a second factor: a sensitive action needs a login with one", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane, "Pilot", { security: SECOND_FACTOR });
    const without = await researcher(db, "jane@uni.nl", { mfa: false });
    const refused = await exportStudy(without, studyId);
    expect(refused.status).toBe(403);
    expect(await codeOf(refused)).toBe("second_factor_required");
    // Without step-up, an older login with a second factor will do
    expect((await exportStudy(await researcher(db, "jane@uni.nl", { stale: true }), studyId)).status).toBe(200);
  });

  it("asks no second factor with AUTH_INSECURE_DISABLE_2FA", async () => {
    app = createApp(db, { insecure: { disable2fa: true, disableEmailVerification: false } });
    const jane = await researcher(db, "jane@uni.nl", { mfa: false });
    const studyId = await createStudy(app, jane, "Pilot", { security: SECOND_FACTOR });
    expect((await exportStudy(jane, studyId)).status).toBe(200);
  });

  it("is turned up freely, and down only as the study's sensitive actions are done", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane);
    const stale = await researcher(db, "jane@uni.nl", { stale: true, mfa: false });
    const both = { stepUp: true, secondFactor: true };
    const up = await putStudy(stale, studyId, { security: both });
    expect(up.status, await up.clone().text()).toBe(200);
    expect(await up.json()).toMatchObject({ security: both });

    // Down: under the security it has, a second factor and a recent login
    expect(await codeOf(await putStudy(stale, studyId, { security: STEP_UP }))).toBe("second_factor_required");
    const noFactor = await researcher(db, "jane@uni.nl", { mfa: false });
    expect(await codeOf(await putStudy(noFactor, studyId, { security: OFF }))).toBe("second_factor_required");
    const old = await researcher(db, "jane@uni.nl", { stale: true });
    expect(await codeOf(await putStudy(old, studyId, { security: SECOND_FACTOR }))).toBe("step_up_required");
    // Other settings change without it
    expect((await putStudy(stale, studyId, { archived: true })).status).toBe(200);
    const down = await putStudy(jane, studyId, { security: OFF });
    expect(down.status, await down.clone().text()).toBe(200);
    expect(await down.json()).toMatchObject({ security: OFF });
  });

  it("is changed by the study's ADMINs only", async () => {
    const jane = await researcher(db, "jane@uni.nl");
    const studyId = await createStudy(app, jane);
    const team = {
      users: [
        { email: "jane@uni.nl", role: "ADMIN" },
        { email: "piet@uni.nl", role: "WRITE" },
      ],
    };
    const put = await app.request(`/api/study/${studyId}/users`, {
      method: "PUT",
      headers: jane,
      body: JSON.stringify(team),
    });
    expect(put.status, await put.clone().text()).toBe(204);
    const piet = await researcher(db, "piet@uni.nl");
    expect((await putStudy(piet, studyId, { security: STEP_UP })).status).toBe(403);
  });
});
