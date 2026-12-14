import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type {
  AnnotationPage,
  AnnotationRow,
  ApiScope,
  CoderList,
  DeploymentStatus,
  ResultsAgreement,
  ResultsAnswers,
  ResultsCoders,
  ResultsUnits,
  VariableValue,
} from "@annotinder/contracts";
import { ApiError, failure, result, studyId, unitsQuery, type ResearcherApi } from "./tools.js";

// The MCP tools for following a study while coders work (docs/api/mcp.md),
// with studies:read: progress, counts of the answers per option, agreement.
// Metadata only: coders by coder id and pseudonym, never who they are; the
// values coders typed (open answers, values from units) only where the
// route gives them (results:read, where the study's AI policy allows reading answers).
// Compact: rounded numbers, no pairs of coders. With results:read (where the
// study's AI policy lets AI read answers) also the units coders disagree on
// (by the researcher's unit ids, which studies:read never gives) and the answers on single units,
// never with the units' data (get_units, units:read): spans by offset and
// length only.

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
      full: s.fullUnits,
      codings: s.codings,
    }));
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

/** At most this many units per get_unit_answers call. */
const MAX_UNITS = 20;

/** An answer as a model reads it: without the coder's client state (done, a false skip), and spans without the text they mark (the unit's). */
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
            slices: s.slices.map((sl) => ({ offset: sl.offset, length: sl.length })),
            ...(s.comment ? { comment: s.comment } : {}),
          })),
        }
      : {}),
    ...(value.relations ? { relations: value.relations } : {}),
    ...(value.comment ? { comment: value.comment } : {}),
  };
}

/**
 * A unit's answers per coder session (coder id and pseudonym), each
 * question's answer under its variable; with the unit version each coder
 * saw only where they saw different ones.
 */
function unitAnswers(externalId: string, rows: AnnotationRow[], names: Map<string, string>) {
  const sessions = new Map<
    number,
    { coder: string | null; version: number | null; answers: Record<string, unknown> }
  >();
  for (const a of rows) {
    const session = sessions.get(a.sessionId) ?? { coder: a.coder, version: a.unitVersionId, answers: {} };
    session.answers[a.variable] = compactAnswer(a.value as VariableValue);
    sessions.set(a.sessionId, session);
  }
  const versions = new Set([...sessions.values()].map((s) => s.version));
  return {
    unit: externalId,
    coders: [...sessions.values()].map((s) => ({
      coder: s.coder,
      pseudonym: s.coder ? (names.get(s.coder) ?? null) : null,
      ...(versions.size > 1 ? { version: s.version } : {}),
      answers: s.answers,
    })),
  };
}

/** Every live answer on the units with these ids (`GET /annotations`, all pages). */
async function answersOn(api: ResearcherApi, study: number, units: string[]): Promise<AnnotationRow[]> {
  const rows: AnnotationRow[] = [];
  let after: number | null = null;
  do {
    const page: AnnotationPage = await api<AnnotationPage>(
      `/study/${study}/annotations?${unitsQuery({ units }, { limit: 10000, after: after ?? undefined })}`,
    );
    rows.push(...page.annotations);
    after = page.next;
  } while (after !== null);
  return rows;
}

/** At most this many units per list_disagreements answer. */
const MAX_DISAGREEMENTS = 500;

export function registerResultTools(server: McpServer, api: ResearcherApi, scopes: ApiScope[]): void {
  getProgressTool(server, api);
  getAnswerCountsTool(server, api);
  getAgreementTool(server, api);
  if (!scopes.includes("results:read")) return;
  listDisagreementsTool(server, api);
  getUnitAnswersTool(server, api);
}

function getProgressTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "get_progress",
    {
      title: "Coding progress",
      description:
        "How far coding is: per unit loop of the deployed study, its units started, complete (they have the coders they need, or stopped), full (no new coder gets them) and stopped (a stop item holds); per coder (coder id and pseudonym, never who they are), the units they answered, their median seconds per unit and, with practice questions, their tries until right.",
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

function listDisagreementsTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "list_disagreements",
    {
      title: "Units coders disagree on",
      description: `The units two or more coders answered on which they disagree, most disagreement first: your unit id, its unit loop, how many coders answered it, and the share of pairs of coders who answered differently (averaged over the loop's questions; open answers left out). Not what they answered: get_unit_answers gives that. Needs the study's AI policy to let AI read answers (the list names units by your unit ids). At most ${MAX_DISAGREEMENTS} units.`,
      inputSchema: {
        studyId,
        top: z.number().int().min(1).max(MAX_DISAGREEMENTS).optional().describe("How many units (default 50)"),
        all: z.boolean().optional().describe("Also the units coders agree on (default false)"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ studyId: study, top = 50, all = false }) => {
      try {
        // Names units by the researcher's unit ids: only where AI may read answers (the route itself
        // needs studies:read only), which a route needing results:read checks, the study's AI policy too
        await api(`/study/${study}/annotations?limit=1`);
        const { units } = await api<ResultsUnits>(`/study/${study}/results/units`);
        const listed = all ? units : units.filter((u) => u.disagreement > 0);
        return result({
          coded: units.length,
          disagreed: units.filter((u) => u.disagreement > 0).length,
          units: listed.slice(0, top).map((u) => ({
            unit: u.externalId,
            loop: u.loop,
            coders: u.coders,
            disagreement: round(u.disagreement),
          })),
          ...(listed.length > top ? { more: listed.length - top } : {}),
        });
      } catch (err) {
        return failure(err);
      }
    },
  );
}

function getUnitAnswersTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "get_unit_answers",
    {
      title: "Answers on units",
      description: `Every coder's answers on up to ${MAX_UNITS} units, by your unit ids: per coder (coder id and pseudonym, never who they are) each question's answer under its variable, as stored (option values, not labels), and where coders of a unit saw different versions of it, which one each saw (get_units can show a version). Never the units themselves (get_units gives those, where allowed): spans by their offset and length in the unit's field only. Only answers on units: not the questions coders answer outside unit loops. Needs the study's AI policy to let AI read answers.`,
      inputSchema: {
        studyId,
        units: z.array(z.string()).min(1).max(MAX_UNITS).describe("Your unit ids (the units' id column)"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ studyId: study, units }) => {
      try {
        const wanted = [...new Set(units)];
        const [rows, names] = await Promise.all([answersOn(api, study, wanted), pseudonyms(api, study)]);
        const byUnit = new Map<string, AnnotationRow[]>();
        for (const row of rows) {
          if (row.externalId === null) continue;
          byUnit.set(row.externalId, [...(byUnit.get(row.externalId) ?? []), row]);
        }
        return result({
          units: wanted.flatMap((u) => (byUnit.has(u) ? [unitAnswers(u, byUnit.get(u)!, names)] : [])),
          ...(byUnit.size < wanted.length ? { noAnswers: wanted.filter((u) => !byUnit.has(u)) } : {}),
        });
      } catch (err) {
        return failure(err);
      }
    },
  );
}
