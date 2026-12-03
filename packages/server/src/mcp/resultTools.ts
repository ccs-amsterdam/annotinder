import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type {
  ApiScope,
  CoderList,
  DeploymentStatus,
  ResultsAgreement,
  ResultsAnswers,
  ResultsCoders,
  ResultsUnit,
  VariableValue,
} from "@annotinder/contracts";
import { ApiError, failure, result, studyId, unitIds, type ResearcherApi } from "./tools.js";

// The MCP tools for following a study while coders work (docs/api/mcp.md),
// with studies:read: progress, counts of the answers per option, agreement.
// Metadata only: coders by coder id and pseudonym, never who they are; the
// values coders typed (open answers, values from units) only where the
// route gives them (results:read, where the study's AI policy allows reading answers).
// Compact: rounded numbers, no pairs of coders. With results:read (where the
// study's AI policy lets AI read answers) also the answers on single units,
// with the unit's data only where it may read unit data too (units:read).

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

/** At most this many units per get_unit_answers call. */
const MAX_UNITS = 20;

/** An answer as a model reads it: without the coder's client state (done, a false skip) and spans' empty texts. */
function compactAnswer(value: VariableValue) {
  if (value.skip) return { skipped: true };
  return {
    ...(value.values ? { values: value.values } : {}),
    ...(value.spans
      ? {
          spans: value.spans.map((s) => ({
            id: s.id,
            field: s.field,
            value: s.value,
            slices: s.slices.map((sl) => (sl.text ? sl : { offset: sl.offset, length: sl.length })),
            ...(s.comment ? { comment: s.comment } : {}),
          })),
        }
      : {}),
    ...(value.relations ? { relations: value.relations } : {}),
    ...(value.comment ? { comment: value.comment } : {}),
  };
}

/** A unit's answers per coder session (coder id and pseudonym), each question's answer under its variable. */
function unitAnswers(unit: ResultsUnit, names: Map<string, string>, withData: boolean) {
  const sessions = new Map<number, { coder: string | null; answers: Record<string, unknown> }>();
  for (const a of unit.answers) {
    const session = sessions.get(a.sessionId) ?? { coder: a.coder, answers: {} };
    session.answers[a.variable] = compactAnswer(a.value);
    sessions.set(a.sessionId, session);
  }
  return {
    unit: unit.externalId,
    ...(withData
      ? unit.versions.length === 1
        ? { data: unit.versions[0]!.data }
        : { versions: unit.versions.map((v) => v.data) }
      : {}),
    coders: [...sessions.values()].map((s) => ({
      coder: s.coder,
      pseudonym: s.coder ? (names.get(s.coder) ?? null) : null,
      answers: s.answers,
    })),
  };
}

export function registerResultTools(server: McpServer, api: ResearcherApi, scopes: ApiScope[]): void {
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

  if (!scopes.includes("results:read")) return;
  server.registerTool(
    "get_unit_answers",
    {
      title: "Answers on units",
      description: `Every coder's answers on up to ${MAX_UNITS} units, by your unit ids: per coder (coder id and pseudonym, never who they are) each question's answer under its variable, as stored (option values, not labels; spans by offset and length). Only answers on units: not the questions coders answer outside unit loops. With the unit's data (as its coders saw it) only where the study's AI policy lets AI read unit data; spans then also have their text. Needs the study's AI policy to let AI read answers.`,
      inputSchema: {
        studyId,
        units: z.array(z.string()).min(1).max(MAX_UNITS).describe("Your unit ids (the units' id column)"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ studyId: study, units }) => {
      try {
        const [ids, names] = await Promise.all([unitIds(api, study), pseudonyms(api, study)]);
        const wanted = [...new Set(units)];
        const found = wanted.flatMap((u) => (ids.has(u) ? [ids.get(u)!] : []));
        const details = await Promise.all(found.map((id) => api<ResultsUnit>(`/study/${study}/results/units/${id}`)));
        const withData = details.every((d) => d.unitData !== false);
        return result({
          units: details.map((d) => unitAnswers(d, names, withData)),
          ...(found.length < wanted.length ? { notFound: wanted.filter((u) => !ids.has(u)) } : {}),
          ...(withData
            ? {}
            : {
                unitData:
                  "Left out: this study's AI policy (or this key) doesn't let AI read unit data; spans have no text. A study ADMIN can allow it in the study's settings.",
              }),
        });
      } catch (err) {
        return failure(err);
      }
    },
  );
}
