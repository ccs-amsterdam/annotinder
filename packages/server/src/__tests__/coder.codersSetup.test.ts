import { describe, expect, it } from "vitest";
import { RecruiterViewSchema, type RecruiterPage } from "@annotinder/contracts";
import { DEMO_PUBLIC_ID } from "../db/publicId.js";
import { query } from "./testDb.js";
import {
  adminHeaders,
  crowdSession,
  db,
  deploySetup,
  redeploy,
  send,
  server,
  setupPending,
  setWho,
  teamSession,
} from "./coderHarness.js";

// The Coders setup besides the distribution (contracts `CodersSetup`): the
// study's most coders, participant id and self sign-up are drafts, which a
// deploy applies (`DeploymentWrite.distribution`). Self sign-up is in
// coderLogins.test.ts.

const saveSettings = async (settings: object) => {
  const res = await server.request("/api/study/1", {
    method: "PUT",
    headers: adminHeaders,
    body: JSON.stringify({ name: "Demo study", ...settings }),
  });
  expect(res.status, await res.clone().text()).toBe(200);
};

/** A participant opens the study's link with these URL parameters. */
const open = (device: string, params: string) =>
  send(device, "/session", {}, { "x-link-secret": "demo-secret", "x-url-params": params });

describe("the participant id", () => {
  it("is a draft: the link asks for the deployed one until a deploy applies the new one", async () => {
    await redeploy({}, [crowdSession(undefined, { participantParam: { param: "participant" } })]);
    await saveSettings({ participantParam: { param: "PID" } });
    expect(await setupPending()).toBe(true);
    expect((await open("a", "participant=P1")).status).toBe(200);
    expect((await open("b", "PID=P2")).status).toBe(400);

    // A deploy that keeps the Coders setup keeps it
    expect((await deploySetup(false)).setup.participantParam).toEqual({ param: "participant" });
    expect(await setupPending()).toBe(true);
    expect((await open("c", "PID=P3")).status).toBe(400);

    expect((await deploySetup()).setup.participantParam).toEqual({ param: "PID" });
    expect(await setupPending()).toBe(false);
    expect((await open("d", "PID=P4")).status).toBe(200);
    expect(await (await open("e", "participant=P5")).json()).toMatchObject({ code: "url_param_missing" });
  });

  it("on the recruiter page is the deployed one", async () => {
    await redeploy({}, [crowdSession(undefined, { participantParam: { param: "PROLIFIC_PID" } })]);
    const made = await server.request("/api/study/1/recruiter", { method: "POST", headers: adminHeaders });
    const { secret } = (await made.json()) as RecruiterPage;
    const params = async () => {
      const res = await server.request(`/api/recruit/${DEMO_PUBLIC_ID}`, { headers: { "x-recruiter-secret": secret } });
      return RecruiterViewSchema.parse(await res.json())
        .params.filter((p) => p.participantId)
        .map((p) => p.key);
    };
    expect(await params()).toEqual(["PROLIFIC_PID"]);
    await saveSettings({ participantParam: { param: "PID" } });
    expect(await params()).toEqual(["PROLIFIC_PID"]);
    await deploySetup(false);
    expect(await params()).toEqual(["PROLIFIC_PID"]);
    await deploySetup();
    expect(await params()).toEqual(["PID"]);
  });

  it("is in the deploy's token as it applies it", async () => {
    await redeploy({}, [crowdSession(undefined, { participantParam: { param: "participant" } })]);
    const deployment = (await (await server.request("/api/study/1/deployment", { headers: adminHeaders })).json()) as {
      designVersionId: number;
    };
    const check = async (distribution: boolean) => {
      const res = await server.request("/api/study/1/deployment/check", {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({ designVersionId: deployment.designVersionId, distribution }),
      });
      return (await res.json()) as { errors: unknown[]; token: string | null };
    };
    const before = await check(true);
    await saveSettings({ participantParam: { param: "PID" } });
    // The token covers the setup it applies
    expect((await check(true)).token).not.toBe(before.token);
    expect((await check(false)).errors).toEqual([]);
  });
});

describe("the most coders", () => {
  it("of a crowd is a draft until deployed", async () => {
    await redeploy({}, [crowdSession()]);
    await saveSettings({ maxCoders: 1 });
    expect(await setupPending()).toBe(true);
    expect((await open("a", "")).status).toBe(200);
    expect((await open("b", "")).status).toBe(200);
    await deploySetup(false);
    expect((await open("c", "")).status).toBe(200);
    expect((await deploySetup()).setup.maxCoders).toBe(1);
    expect(await (await open("d", "")).json()).toMatchObject({ code: "study_full" });
  });

  it("of a team not deployed yet is the draft's, for the researchers adding coders", async () => {
    await query(db, "DELETE FROM deployment_versions WHERE study_id = 1");
    await query(db, "DELETE FROM deployments WHERE study_id = 1");
    await setWho({ kind: "team" });
    const coders = await query<{ n: number }>(
      db,
      "SELECT count(*)::int AS n FROM coders WHERE study_id = 1 AND joined_by IN ('invited', 'signed_up')",
    );
    await saveSettings({ maxCoders: coders[0]!.n + 1 });
    const add = (email: string) =>
      server.request("/api/study/1/coders", {
        method: "POST",
        headers: adminHeaders,
        body: JSON.stringify({ coders: [{ email }] }),
      });
    expect((await add("one@uni.nl")).status).toBe(201);
    expect(await (await add("two@uni.nl")).json()).toMatchObject({ code: "limit_reached" });
    // Deployed (without a most), the deployed one counts
    await redeploy({}, [teamSession({ mode: "divided", divide: {} })]);
    await saveSettings({ maxCoders: coders[0]!.n + 2 });
    expect((await add("two@uni.nl")).status).toBe(201);
    await deploySetup();
    expect(await (await add("three@uni.nl")).json()).toMatchObject({ code: "limit_reached" });
  });
});
