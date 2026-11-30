import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type {
  ApiScope,
  DeploymentResponse,
  DesignVersion,
  DesignVersionMeta,
  PendingChanges,
  StudyOverview,
  StudyResponse,
  UnitField,
} from "@annotinder/contracts";

// The MCP tools (docs/api/mcp.md): thin handlers over the researcher API,
// which they call as the key's researcher (`ResearcherApi`), so roles,
// scopes, suspension and limits are those of any script. Each picks what a
// model needs and leaves out what never goes to an assistant: unit texts and
// field values, answers, coder ids, names and emails, `$session` values and
// link secrets (the routes these tools call return none of them, except
// where noted below).

/** Calls a researcher route (a GET under /api) as the key's researcher; throws `ApiError`. */
export type ResearcherApi = <T>(path: string) => Promise<T>;

/** A researcher route's refusal, as the tool reports it. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** A tool's result: the value as JSON text, and as structured content. */
const result = (value: Record<string, unknown>) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
  structuredContent: value,
});

/** What a tool says when the API refused: its message, so the model can explain or retry. */
const failure = (err: unknown) => {
  if (!(err instanceof ApiError)) throw err;
  const message =
    err.status === 404
      ? "Study not found, or the researcher has no role in it (list_studies shows theirs)"
      : err.message;
  return { content: [{ type: "text" as const, text: message }], isError: true };
};

const studyId = z.number().int().positive().describe("The study's id, as list_studies shows it");

/** The design versions with their numbers as people see them (v1, v2, ...: by age) and status. */
async function versionsOf(api: ResearcherApi, study: number) {
  const [{ versions }, deployment] = await Promise.all([
    api<{ versions: DesignVersionMeta[] }>(`/study/${study}/design`),
    api<DeploymentResponse | null>(`/study/${study}/deployment`),
  ]);
  const latest = versions.at(-1);
  return versions.map((v, i) => ({
    meta: v,
    version: i + 1,
    status:
      v.id === deployment?.designVersionId
        ? ("live" as const)
        : v.id === latest?.id && !v.immutable
          ? ("draft" as const)
          : ("history" as const),
  }));
}

/** A version as a model sees it: never who saved it (`updatedBy` is an email). */
const versionInfo = ({ meta, version, status }: Awaited<ReturnType<typeof versionsOf>>[number]) => ({
  version,
  status,
  note: meta.note,
  updated: meta.updated,
  revision: meta.revision,
  valid: meta.valid,
});

/** The overview's set groups; a `coder_set`'s sets are named by coder id: only how many. */
const groupsOf = (groups: StudyOverview["groups"]) =>
  groups.map((g) =>
    g.name === "coder_set"
      ? { name: g.name, coders: g.sets.length, units: g.sets.reduce((n, s) => n + s.units, 0) }
      : g,
  );

/** The tools a key's scopes allow. */
export function registerTools(server: McpServer, api: ResearcherApi, scopes: ApiScope[]): void {
  if (!scopes.includes("studies:read")) return;

  server.registerTool(
    "list_studies",
    {
      title: "List studies",
      description:
        "The studies the researcher has a role in: id, name, whether it is archived, and who codes (expert coders or a crowd; null until its first deploy).",
      inputSchema: { after: z.number().int().positive().optional().describe("For the next page: `next` of the last") },
      annotations: { readOnlyHint: true },
    },
    async ({ after }) => {
      try {
        const page = await api<{ studies: StudyResponse[]; next?: number }>(
          `/study?limit=100${after ? `&after=${after}` : ""}`,
        );
        return result({
          studies: page.studies.map((s) => ({
            id: s.id,
            name: s.name,
            archived: s.archived,
            coderKind: s.coderKind,
            created: s.created,
            ...(s.suspendedAt ? { suspended: true } : {}),
          })),
          ...(page.next ? { next: page.next } : {}),
        });
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    "get_study_overview",
    {
      title: "Study overview",
      description:
        "Where a study stands, in counts: units, sets, coders, answers and finished codings; whether it is deployed and active, its live design version, and what is waiting to be deployed.",
      inputSchema: { studyId },
      annotations: { readOnlyHint: true },
    },
    async ({ studyId: study }) => {
      try {
        const [overview, deployment, pending, versions] = await Promise.all([
          api<StudyOverview>(`/study/${study}/overview`),
          api<DeploymentResponse | null>(`/study/${study}/deployment`),
          api<PendingChanges>(`/study/${study}/deployment/pending`),
          versionsOf(api, study),
        ]);
        const live = versions.find((v) => v.status === "live");
        return result({
          units: overview.units,
          sets: groupsOf(overview.groups),
          coders: overview.coders,
          answers: overview.answers,
          codings: overview.codings,
          lastActivity: overview.lastActivity,
          deployment: deployment
            ? {
                active: deployment.active,
                liveVersion: live?.version ?? null,
                updated: deployment.updated,
                links: deployment.links ?? null,
                warnings: deployment.warnings ?? [],
              }
            : null,
          pending: {
            units: pending.units,
            designVersion: versions.find((v) => v.meta.id === pending.designVersionId)?.version ?? null,
          },
        });
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    "list_design_versions",
    {
      title: "List design versions",
      description:
        "A study's design versions (v1, v2, ...): which is live (deployed), which is the draft, when each was saved, and whether it passes validation.",
      inputSchema: { studyId },
      annotations: { readOnlyHint: true },
    },
    async ({ studyId: study }) => {
      try {
        return result({ versions: (await versionsOf(api, study)).map(versionInfo) });
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    "get_design",
    {
      title: "Get a design",
      description:
        "A study's design: its items (questions, unit loops, conditions, end items), session, public info and declared unit fields, as JSON in the format of the resource annotinder://schema/design. By default the draft, else the live version.",
      inputSchema: {
        studyId,
        version: z
          .number()
          .int()
          .positive()
          .optional()
          .describe("A version number (v1, v2, ...), as list_design_versions shows"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ studyId: study, version }) => {
      try {
        const versions = await versionsOf(api, study);
        const chosen =
          version === undefined
            ? (versions.find((v) => v.status === "draft") ??
              versions.find((v) => v.status === "live") ??
              versions.at(-1))
            : versions.find((v) => v.version === version);
        if (!chosen)
          return failure(
            new ApiError(400, version ? `There is no version ${version}` : "This study has no design yet"),
          );
        const design = await api<DesignVersion>(`/study/${study}/design/${chosen.meta.id}`);
        return result({
          ...versionInfo(chosen),
          formatVersion: design.formatVersion,
          design: { public: design.public, session: design.session, units: design.units, items: design.items },
        });
      } catch (err) {
        return failure(err);
      }
    },
  );

  server.registerTool(
    "get_units_summary",
    {
      title: "Units summary",
      description:
        "A study's units without their content: how many there are (in the draft), the declared unit fields (name, type, description), and the sets per set column with their sizes.",
      inputSchema: { studyId },
      annotations: { readOnlyHint: true },
    },
    async ({ studyId: study }) => {
      try {
        const [fields, overview] = await Promise.all([
          api<UnitField[]>(`/study/${study}/units/fields`),
          api<StudyOverview>(`/study/${study}/overview`),
        ]);
        return result({ units: overview.units, fields, sets: groupsOf(overview.groups) });
      } catch (err) {
        return failure(err);
      }
    },
  );
}
