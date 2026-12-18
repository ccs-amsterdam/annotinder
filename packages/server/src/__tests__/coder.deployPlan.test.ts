import { describe, expect, it } from "vitest";
import type { DeploymentPlan, DeploymentResponse, DeploymentVersion } from "@annotinder/contracts";
import { confirms, planToken, type Plan } from "../shared/deployPlan.js";
import {
  adminHeaders,
  server,
  designFor,
  sentimentQuestion,
  crowdSession,
  draftUnit,
  unitByExternalId,
  setDistribution,
  db,
} from "./coderHarness.js";
import { query } from "./testDb.js";

// The dry run of a deploy and its confirmation token (issue #22,
// shared/deployPlan.ts).

const loop = (children: object[] = [sentimentQuestion]) => ({
  type: "unit_loop",
  id: "loop_1",
  label: "main_loop",
  units: {},
  children: [{ type: "layout", template: "" }, ...children],
});

/** Saves a design (a crowd's session; the loop) as a new version: its id. */
async function saveDesign(items: object[] = [crowdSession(), loop()]): Promise<number> {
  const res = await server.request("/api/study/1/design", {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify(await designFor(items)),
  });
  expect(res.status, await res.clone().text()).toBe(201);
  return ((await res.json()) as { id: number }).id;
}

const check = async (body: object, headers: Record<string, string> = adminHeaders) =>
  server.request("/api/study/1/deployment/check", { method: "POST", headers, body: JSON.stringify(body) });
const deploy = async (body: object, headers: Record<string, string> = adminHeaders) =>
  server.request("/api/study/1/deployment", { method: "PUT", headers, body: JSON.stringify(body) });
const deployment = async () =>
  (await (await server.request("/api/study/1/deployment", { headers: adminHeaders })).json()) as DeploymentResponse;

describe("a deploy's dry run", () => {
  it("says what the deploy does without doing it, and its token deploys exactly that", async () => {
    const before = await deployment();
    const id = await saveDesign();
    const res = await check({ designVersionId: id, units: true });
    expect(res.status, await res.clone().text()).toBe(200);
    const plan = (await res.json()) as DeploymentPlan;
    expect(plan).toMatchObject({
      designVersionId: id,
      errors: [],
      firstDeploy: false,
      changes: { design: true },
      token: expect.stringMatching(/^\d+\.[0-9a-f]{64}$/),
    });
    // Nothing deployed
    expect(await deployment()).toEqual(before);

    const deployed = await deploy({ designVersionId: id, units: true, confirm: plan.token });
    expect(deployed.status, await deployed.clone().text()).toBe(200);
    const result = (await deployed.json()) as DeploymentResponse;
    expect(result.designVersionId).toBe(id);
    expect(result.warnings ?? []).toEqual(plan.warnings);
  });

  it("refuses a token when the draft changed since: 409 deploy_changed with the new plan", async () => {
    const id = await saveDesign();
    const { token } = (await (await check({ designVersionId: id, units: true })).json()) as DeploymentPlan;
    // A unit added in the meantime (e.g. in the web client)
    const { data } = await draftUnit((await unitByExternalId("unit-1")).id);
    const upload = await server.request("/api/study/1/units", {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ units: [{ externalId: "late", data }] }),
    });
    expect(upload.status, await upload.clone().text()).toBe(201);

    const stale = await deploy({ designVersionId: id, units: true, confirm: token });
    expect(stale.status).toBe(409);
    const body = (await stale.json()) as { code: string; plan: DeploymentPlan };
    expect(body.code).toBe("deploy_changed");
    expect(body.plan.token).not.toBe(token);
    // The new plan's token deploys
    expect((await deploy({ designVersionId: id, units: true, confirm: body.plan.token })).status).toBe(200);
  });

  it("refuses a token when which units coders get changed since", async () => {
    const id = await saveDesign();
    const divided = (min: number) => ({ mode: "divided", divide: { codersPerUnit: { min } } });
    await setDistribution(divided(1));
    const { token } = (await (await check({ designVersionId: id, units: false })).json()) as DeploymentPlan;
    await setDistribution(divided(3));
    expect((await deploy({ designVersionId: id, units: false, confirm: token })).status).toBe(409);
  });

  it("covers the request: a token for other options, or a made-up one, is refused", async () => {
    const id = await saveDesign();
    const { token } = (await (await check({ designVersionId: id, units: false })).json()) as DeploymentPlan;
    expect((await deploy({ designVersionId: id, units: false, active: false, confirm: token })).status).toBe(409);
    expect((await deploy({ designVersionId: id, units: false, confirm: "123.abc" })).status).toBe(409);
    expect((await deploy({ designVersionId: id, units: false, confirm: token })).status).toBe(200);
  });

  it("gives the errors and no token; the deploy is refused with them", async () => {
    // A question name used twice
    const id = await saveDesign([crowdSession(), loop([sentimentQuestion, sentimentQuestion])]);
    const plan = (await (await check({ designVersionId: id, units: true })).json()) as DeploymentPlan;
    expect(plan.errors.map((e) => e.code)).toEqual(["design_invalid"]);
    expect(plan.token).toBeNull();
    const refused = await deploy({ designVersionId: id, units: true });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ code: "deploy_invalid", deployIssues: plan.errors });
  });

  it("is open to readers of the study; deploying needs ADMIN", async () => {
    const id = await saveDesign();
    const reader = { ...adminHeaders, "x-dev-role": "READ" };
    const res = await check({ designVersionId: id }, reader);
    expect(res.status).toBe(200);
    const { token } = (await res.json()) as DeploymentPlan;
    expect((await deploy({ designVersionId: id, confirm: token }, reader)).status).toBe(403);
  });
});

describe("a deploy without the draft distribution (distribution: false)", () => {
  const divided = { mode: "divided", divide: { codersPerUnit: { min: 2 } } };
  const pending = async () =>
    (await (await server.request("/api/study/1/deployment/pending", { headers: adminHeaders })).json()) as {
      distribution: boolean;
    };
  const distributions = async () =>
    (await (await server.request("/api/study/1/distribution", { headers: adminHeaders })).json()) as {
      draft: unknown;
      deployed: unknown;
    };

  it("keeps the deployed distribution; the draft stays pending", async () => {
    const id = await saveDesign();
    const before = (await distributions()).deployed;
    await setDistribution(divided);
    expect((await pending()).distribution).toBe(true);

    const plan = (await (await check({ designVersionId: id, distribution: false })).json()) as DeploymentPlan;
    expect(plan.changes.distribution).toBe(false);
    const res = await deploy({ designVersionId: id, distribution: false, confirm: plan.token });
    expect(res.status, await res.clone().text()).toBe(200);
    expect((await distributions()).deployed).toEqual(before);
    expect((await pending()).distribution).toBe(true);

    // The next deploy with it applies the draft
    const withIt = (await (await check({ designVersionId: id })).json()) as DeploymentPlan;
    expect(withIt.changes.distribution).toBe(true);
    expect(withIt.token).not.toBe(plan.token);
    expect((await deploy({ designVersionId: id, confirm: withIt.token })).status).toBe(200);
    expect((await distributions()).deployed).toMatchObject(divided);
    expect((await pending()).distribution).toBe(false);
  });

  it("has its own token: one for applying the draft doesn't confirm keeping the deployed one", async () => {
    const id = await saveDesign();
    await setDistribution(divided);
    const { token } = (await (await check({ designVersionId: id })).json()) as DeploymentPlan;
    expect((await deploy({ designVersionId: id, distribution: false, confirm: token })).status).toBe(409);
  });

  it("is ignored on the first deploy: it takes the draft", async () => {
    await query(db, "DELETE FROM deployment_versions WHERE study_id = 1");
    await query(db, "DELETE FROM deployments WHERE study_id = 1");
    const id = await saveDesign();
    await setDistribution(divided);
    const plan = (await (await check({ designVersionId: id, distribution: false })).json()) as DeploymentPlan;
    expect(plan).toMatchObject({ firstDeploy: true, changes: { distribution: true } });
    const res = await deploy({ designVersionId: id, distribution: false, confirm: plan.token });
    expect(res.status, await res.clone().text()).toBe(200);
    expect((await distributions()).deployed).toMatchObject(divided);
  });
});

describe("a deploy's token", () => {
  const plan = { fingerprint: "abc" } as Plan;

  it("expires, and is for one study and one plan", () => {
    const now = Date.now();
    const token = planToken("secret", 1, plan, now);
    expect(confirms("secret", 1, plan, token, now + 14 * 60_000)).toBe(true);
    expect(confirms("secret", 1, plan, token, now + 16 * 60_000)).toBe(false);
    expect(confirms("secret", 2, plan, token, now)).toBe(false);
    expect(confirms("secret", 1, { fingerprint: "abd" } as Plan, token, now)).toBe(false);
    expect(confirms("other", 1, plan, token, now)).toBe(false);
    // Its time can't be moved
    const [, signature] = token.split(".");
    expect(confirms("secret", 1, plan, `${now + 10 ** 9}.${signature}`, now)).toBe(false);
  });
});

describe("the deploy history", () => {
  it("says who deployed and how", async () => {
    const id = await saveDesign();
    const headers = { ...adminHeaders, "x-dev-email": "jane@uni.nl" };
    expect((await deploy({ designVersionId: id, units: true }, headers)).status).toBe(200);
    const versions = (await (
      await server.request("/api/study/1/deployment/versions", { headers: adminHeaders })
    ).json()) as DeploymentVersion[];
    expect(versions[0]).toMatchObject({
      designVersionId: id,
      deployedBy: "jane@uni.nl",
      deployedVia: "web",
      keyName: null,
    });
    // Deploys from before this was recorded: unknown
    expect(versions.at(-1)).toMatchObject({ deployedBy: null, deployedVia: null });
  });
});
