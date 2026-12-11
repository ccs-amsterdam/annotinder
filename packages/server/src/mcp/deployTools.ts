import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  deployIssueText,
  type CoderChange,
  type DeployIssue,
  type DeploymentPlan,
  type DeploymentResponse,
  type DeploymentWrite,
} from "@annotinder/contracts";
import { ApiError, failure, result, studyId, versionsOf, type ResearcherApi } from "./tools.js";

// The MCP tools that deploy (docs/api/mcp.md, issue #22), for keys with
// studies:deploy: deploy_study, in two calls (a dry run, then the deploy
// with its token, once the researcher agreed), and pause_study. The server
// checks that the deploy is what the dry run showed; that the researcher
// agreed rests on the instructions. Never links; coders by their coder id.

/** An issue for the model: its text, and the coders it is about (coder ids), no unit ids. */
const issueFor = (issue: DeployIssue) => ({
  code: issue.code,
  text: deployIssueText(issue),
  ...(issue.coders ? { coders: issue.coders } : {}),
});

/** What a deploy does, in plain sentences, besides the warnings. */
function whatHappens(plan: DeploymentPlan, live: boolean): string[] {
  const said: string[] = [];
  if (plan.firstDeploy) said.push("This is the first deploy: coders can start with the study's link.");
  if (plan.changes.design) said.push("Coders get the new design version.");
  if (plan.changes.join) said.push("How new coders join changes (the Coders page).");
  if (plan.changes.distribution) said.push("Which units new coders get changes (the Coders page).");
  said.push(
    ...existingCoders("join", plan.coderChanges.join),
    ...existingCoders("units", plan.coderChanges.distribution),
  );
  const u = plan.changes.units;
  if (u)
    said.push(`Units: ${u.added} added, ${u.changed} changed, ${u.removed} removed${u.sets ? ", sets changed" : ""}.`);
  if (live && !plan.changes.design && !u && !plan.changes.distribution && !plan.changes.join)
    said.push("Nothing changes: the design, units, how coders join and which units they get are deployed already.");
  said.push(
    plan.reopenMinutes === null
      ? "Coders can go back to their session at any time (the reopen time, in the study's Settings)."
      : `Coders can go back to their session for ${plan.reopenMinutes} minutes after finishing (the reopen time, in the study's Settings).`,
  );
  return said;
}

/** What a deploy does to the coders who are in and whom a changed setting affects, as the researchers chose. */
function existingCoders(setting: "join" | "units", change: CoderChange | null): string[] {
  if (!change) return [];
  const { canContinue, reopenable } = change.affected;
  const who =
    setting === "join"
      ? `${canContinue} coders who joined by the link can still continue (${reopenable} of them by going back to a finished session)`
      : `${canContinue} coders who can still continue (${reopenable} of them by going back to a finished session) get units another way`;
  const does = {
    keep: "they go on as they are",
    move: "they get units the new way from now on",
    block: "they are blocked: they can't continue (their answers stay)",
  };
  return [`${who}: ${does[change.choice ?? "keep"]} (chosen on the Coders page).`];
}

/** A plan as the dry run reports it. */
const planReport = (plan: DeploymentPlan, live: boolean, version: number | null) => ({
  designVersion: version,
  canDeploy: plan.errors.length === 0,
  errors: plan.errors.map(issueFor),
  warnings: plan.warnings.map(issueFor),
  whatHappens: whatHappens(plan, live),
  firstDeploy: plan.firstDeploy,
  changes: plan.changes,
  reopenMinutes: plan.reopenMinutes,
  ...(plan.token ? { confirm: plan.token } : {}),
  next:
    plan.errors.length > 0
      ? "Fix the errors first; nothing was deployed."
      : "Nothing was deployed yet. Show the researcher what happens and every warning, with what it means for coders, and wait for their reply: call deploy_study again with confirm only after they explicitly agree to this plan. A request to deploy made before they saw it (also 'deploy as is') is not that agreement.",
});

export function registerDeployTools(server: McpServer, api: ResearcherApi): void {
  deployStudyTool(server, api);
  pauseStudyTool(server, api);
}

function deployStudyTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "deploy_study",
    {
      title: "Deploy a study",
      description:
        "Makes the draft live for coders, in two calls. First without confirm: a dry run that deploys nothing and says what would happen (errors, warnings, unit changes, links, and on the first deploy who codes, fixed for good), with a confirm token. Show the researcher all of it, every warning with what it means for coders, and ask them. Only after they explicitly agree to the plan they saw, call again with the same arguments and confirm: never in the same turn as the dry run, and a request to deploy made before the dry run doesn't count as agreeing. If something changed in between, nothing is deployed and you get the new plan: ask again.",
      inputSchema: {
        studyId,
        design: z.boolean().default(true).describe("Deploy the design's draft (false: keep the live design)"),
        units: z.boolean().default(true).describe("Deploy the draft units and sets (false: keep the live ones)"),
        confirm: z
          .string()
          .optional()
          .describe("The token of the dry run, once the researcher agreed to what it showed"),
      },
      annotations: { destructiveHint: true, idempotentHint: false },
    },
    async ({ studyId: study, design, units, confirm }) => {
      try {
        const [versions, deployment] = await Promise.all([
          versionsOf(api, study),
          api<DeploymentResponse | null>(`/study/${study}/deployment`),
        ]);
        const live = versions.find((v) => v.status === "live");
        const draft = versions.find((v) => v.status === "draft") ?? (live ? undefined : versions.at(-1));
        const chosen = !live ? draft : design && draft ? draft : live;
        if (!chosen) return failure(new ApiError(400, "The study has no design yet: save one first"));
        const body: DeploymentWrite = {
          designVersionId: chosen.meta.id,
          // The first deploy always takes the draft units
          units: !live || units,
          // Deploying doesn't resume a paused study (pause_study does)
          active: deployment?.active ?? true,
        };
        if (confirm === undefined) {
          const plan = await api<DeploymentPlan>(`/study/${study}/deployment/check`, { method: "POST", body });
          return result({ dryRun: true, ...planReport(plan, !!live, chosen.version) });
        }
        return await deploy(api, study, { ...body, confirm }, !!live, chosen.version);
      } catch (err) {
        return failure(err);
      }
    },
  );
}

/** The deploy, with the dry run's token: what was deployed, or the new plan if it changed since. */
async function deploy(
  api: ResearcherApi,
  study: number,
  body: DeploymentWrite & { confirm: string },
  live: boolean,
  version: number,
) {
  try {
    const done = await api<DeploymentResponse>(`/study/${study}/deployment`, { method: "PUT", body });
    return result({
      deployed: true,
      liveVersion: version,
      active: done.active,
      warnings: (done.warnings ?? []).map(issueFor),
      note: "Tell the researcher what was deployed, and the warnings again.",
    });
  } catch (err) {
    if (err instanceof ApiError && err.code === "deploy_changed") {
      const plan = (err.body as { plan: DeploymentPlan }).plan;
      return result({
        deployed: false,
        changed:
          "What this deploy does changed since the dry run (e.g. units saved in AnnoTinder), or its token expired: nothing was deployed.",
        ...planReport(plan, live, version),
      });
    }
    throw err;
  }
}

function pauseStudyTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "pause_study",
    {
      title: "Pause or resume a study",
      description:
        "Pauses a deployed study (coders save what they have open, but get no new units or sessions) or resumes it. Changes nothing else. Ask the researcher first.",
      inputSchema: {
        studyId,
        paused: z.boolean().describe("true: pause; false: resume"),
      },
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async ({ studyId: study, paused }) => {
      try {
        const deployment = await api<DeploymentResponse | null>(`/study/${study}/deployment`);
        if (!deployment) return failure(new ApiError(400, "The study isn't deployed yet: deploy it first"));
        const done = await api<DeploymentResponse>(`/study/${study}/deployment`, {
          method: "PUT",
          body: { designVersionId: deployment.designVersionId, units: false, active: !paused },
        });
        return result({ active: done.active, paused: !done.active });
      } catch (err) {
        return failure(err);
      }
    },
  );
}
