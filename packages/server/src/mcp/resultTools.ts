import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type {
  CoderList,
  DeploymentStatus,
  ResultsAgreement,
  ResultsAnswers,
  ResultsCoders,
} from "@annotinder/contracts";
import { ApiError, failure, result, studyId, type ResearcherApi } from "./tools.js";

// The MCP tools for following a study while coders work (docs/api/mcp.md),
// with studies:read: progress, counts of the answers per option, agreement.
// Metadata only: coders by coder id and pseudonym, never who they are; the
// values coders typed (open answers, values from units) only where the
// route gives them (results:read, where the study's AI policy allows reading answers).
// Compact: rounded numbers, no pairs of coders.

const round = (n: number | null) => (n === null ? null : Math.round(n * 1000) / 1000);

/** The study's coders' pseudonyms by coder id. */
async function pseudonyms(api: ResearcherApi, study: number): Promise<Map<string, string>> {
  const list = await api<CoderList>(`/study/${study}/coders`);
  return new Map(list.coders.map((c) => [c.coder, c.pseudonym]));
}

/** The deployed study's units per loop; null before the first deploy. */
async function unitProgress(api: ResearcherApi, study: number) {
  try {
    const status = await api<DeploymentStatus>(`/study/${study}/deployment/status`);
    return status.sources.map((s) => ({
      loop: s.title,
      set: s.set,
      queue: s.queue,
      units: s.totalUnits,
      started: s.startedUnits,
      complete: s.completeUnits,
      codings: s.codings,
    }));
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

export function registerResultTools(server: McpServer, api: ResearcherApi): void {
  getProgressTool(server, api);
  getAnswerCountsTool(server, api);
  getAgreementTool(server, api);
}

function getProgressTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "get_progress",
    {
      title: "Coding progress",
      description:
        "How far coding is: per unit loop of the deployed study, its units started and complete; per coder (coder id and pseudonym, never who they are), the units they answered, their median seconds per unit and, with practice questions, their tries until right.",
      inputSchema: { studyId },
      annotations: { readOnlyHint: true },
    },
    async ({ studyId: study }) => {
      try {
        const [loops, { coders }, names] = await Promise.all([
          unitProgress(api, study),
          api<ResultsCoders>(`/study/${study}/results/coders`),
          pseudonyms(api, study),
        ]);
        return result({
          deployed: loops !== null,
          loops: loops ?? [],
          coders: coders.map((c) => ({
            coder: c.coder,
            pseudonym: c.coder ? (names.get(c.coder) ?? null) : null,
            units: c.units,
            medianUnitSeconds: round(c.medianUnitSeconds),
            practiceTries: round(c.practiceTries),
          })),
        });
      } catch (err) {
        return failure(err);
      }
    },
  );
}

function getAnswerCountsTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "get_answer_counts",
    {
      title: "Answer counts",
      description:
        "Per question of the deployed design (a scale per item): how many answered and skipped, and how often each option was chosen (at most `top` values per question, most often first). Open answers are not counted per value.",
      inputSchema: {
        studyId,
        top: z.number().int().min(1).max(100).optional().describe("Values per question (default 20)"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ studyId: study, top = 20 }) => {
      try {
        const { questions } = await api<ResultsAnswers>(`/study/${study}/results/answers`);
        return result({
          questions: questions.map((q) => ({
            question: q.question,
            ...(q.item ? { item: q.item } : {}),
            ...(q.loop ? { loop: q.loop } : {}),
            type: q.type,
            answered: q.answered,
            skipped: q.skipped,
            counts: q.counts.slice(0, top),
            ...(q.counts.length > top ? { moreValues: q.counts.length - top } : {}),
          })),
        });
      } catch (err) {
        return failure(err);
      }
    },
  );
}

function getAgreementTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "get_agreement",
    {
      title: "Agreement",
      description:
        "How much coders agree, per question in a unit loop (and per option of a question with several answers, per label of a span question): Krippendorff's alpha, the share of agreeing pairs, and the units two or more coders answered. With perCoder, each coder's (coder id) agreement with the others.",
      inputSchema: {
        studyId,
        perCoder: z.boolean().optional().describe("Add each coder's agreement with the others (default false)"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ studyId: study, perCoder = false }) => {
      try {
        const { questions } = await api<ResultsAgreement>(`/study/${study}/results/agreement`);
        return result({
          questions: questions.map((q) => ({
            question: q.question,
            ...(q.item ? { item: q.item } : {}),
            ...(q.option !== null ? { option: q.option } : {}),
            loop: q.loop,
            metric: q.metric,
            alpha: round(q.alpha),
            percent: round(q.percent),
            units: q.units,
            ...(perCoder
              ? {
                  coders: q.coders.map((c) => ({
                    coder: c.coder,
                    units: c.units,
                    percent: round(c.percent),
                    kappa: round(c.kappa),
                  })),
                }
              : {}),
          })),
        });
      } catch (err) {
        return failure(err);
      }
    },
  );
}
