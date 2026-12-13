import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { diffDesigns } from "./diff.js";
import type {
  ApiScope,
  CoderList,
  DeploymentResponse,
  DesignVersion,
  DesignVersionMeta,
  PendingChanges,
  StudyOverview,
  StudyResponse,
  UnitField,
  UnitMeta,
  UnitPage,
  UnitVersionPage,
} from "@annotinder/contracts";

// The MCP tools (docs/api/mcp.md): thin handlers over the researcher API,
// which they call as the key's researcher (`ResearcherApi`), so roles,
// scopes, suspension and limits are those of any script. Each picks what a
// model needs and leaves out what never goes to an assistant: unit texts and
// field values, answers, coders' names, email addresses and participant ids,
// `$session` values and link secrets (the routes these tools call return
// none of them). Coders are named by their coder id (random, it says
// nothing about the person: docs/coder-identity.md) and pseudonym only.

/** All of a study's draft units' ids, by the researcher's unit id. */
export async function unitIds(api: ResearcherApi, study: number): Promise<Map<string, number>> {
  const ids = new Map<string, number>();
  let after: number | undefined;
  do {
    const page = await api<{ units: UnitMeta[]; next?: number }>(
      `/study/${study}/units?limit=10000${after ? `&after=${after}` : ""}`,
    );
    for (const u of page.units) ids.set(u.externalId, u.id);
    after = page.next;
  } while (after);
  return ids;
}

/** A query string with the researcher's unit ids and unit version ids repeated per value (contracts `UnitFiltersSchema`), and other parameters. */
export function unitsQuery(
  { units = [], unitVersions = [] }: { units?: string[]; unitVersions?: number[] },
  other: Record<string, string | number | undefined> = {},
): URLSearchParams {
  const params = new URLSearchParams();
  for (const u of units) params.append("units", u);
  for (const v of unitVersions) params.append("unitVersions", String(v));
  for (const [name, value] of Object.entries(other)) if (value !== undefined) params.set(name, String(value));
  return params;
}

/** How to call a route: GET without a body by default. */
export interface ApiInit {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  /** Sent as JSON. */
  body?: unknown;
}

/** Calls a researcher route (under /api) as the key's researcher; throws `ApiError`. */
export type ResearcherApi = <T>(path: string, init?: ApiInit) => Promise<T>;

/** A researcher route's refusal, as the tool reports it. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** The route's `code`, e.g. `design_conflict`. */
    readonly code?: string,
    /** The route's whole answer. */
    readonly body?: unknown,
  ) {
    super(message);
  }
}

/** A tool's result: the value as JSON text, and as structured content. */
export const result = (value: Record<string, unknown>) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
  structuredContent: value,
});

/** What a tool says when the API refused: its message, so the model can explain or retry. */
export const failure = (err: unknown) => {
  if (!(err instanceof ApiError)) throw err;
  const message =
    err.status === 404
      ? "Study not found, or the researcher has no role in it (list_studies shows theirs)"
      : err.message;
  return { content: [{ type: "text" as const, text: message }], isError: true };
};

export const studyId = z.number().int().positive().describe("The study's id, as list_studies shows it");

/** The design versions with their numbers as people see them (v1, v2, ...: by age) and status. */
export async function versionsOf(api: ResearcherApi, study: number) {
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
export const versionInfo = ({ meta, version, status }: Awaited<ReturnType<typeof versionsOf>>[number]) => ({
  version,
  status,
  note: meta.note,
  updated: meta.updated,
  revision: meta.revision,
  valid: meta.valid,
});

/** The read tools, if the key has studies:read (writeTools.ts: the others). */
export function registerTools(server: McpServer, api: ResearcherApi, scopes: ApiScope[]): void {
  if (!scopes.includes("studies:read")) return;

  listStudiesTool(server, api);
  getStudyOverviewTool(server, api);
  listDesignVersionsTool(server, api);
  getDesignTool(server, api);
  getUnitsSummaryTool(server, api);
  diffDraftVsLiveTool(server, api);
  listCodersTool(server, api);
  if (scopes.includes("units:read")) getUnitsTool(server, api);
}

function listStudiesTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "list_studies",
    {
      title: "List studies",
      description:
        "The studies the researcher has a role in, newest first: id, name, whether it is archived, and how new coders join (join: by signing in, or by the link without; null until the researcher chooses).",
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
            join: s.join,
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
}

function getStudyOverviewTool(server: McpServer, api: ResearcherApi): void {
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
          // A coder_set's sets are named by coder id
          sets: overview.groups,
          coders: overview.coders,
          answers: overview.answers,
          codings: overview.codings,
          lastActivity: overview.lastActivity,
          deployment: deployment
            ? {
                active: deployment.active,
                liveVersion: live?.version ?? null,
                updated: deployment.updated,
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
}

function listDesignVersionsTool(server: McpServer, api: ResearcherApi): void {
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
}

function getDesignTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "get_design",
    {
      title: "Get a design",
      description:
        "A study's design: its items (coder blocks and unit loops, with their questions, conditions and end items), session, public info and declared unit fields, as JSON in the format of the resource annotinder://schema/design. By default the draft, else the live version.",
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
          design: designParts(design),
        });
      } catch (err) {
        return failure(err);
      }
    },
  );
}

function getUnitsSummaryTool(server: McpServer, api: ResearcherApi): void {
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
        return result({ units: overview.units, fields, sets: overview.groups });
      } catch (err) {
        return failure(err);
      }
    },
  );
}

function diffDraftVsLiveTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "diff_draft_vs_live",
    {
      title: "Draft against live",
      description:
        "What deploying would change: the items added, removed, changed, moved or reordered in the draft design against the live (deployed) one, whether the Study entry, public info or unit fields changed, and how many units would be added, changed or removed. Before the first deploy, everything is new.",
      inputSchema: { studyId },
      annotations: { readOnlyHint: true },
    },
    async ({ studyId: study }) => {
      try {
        const [pending, versions] = await Promise.all([
          api<PendingChanges>(`/study/${study}/deployment/pending`),
          versionsOf(api, study),
        ]);
        const live = versions.find((v) => v.status === "live");
        const draft = versions.find((v) => v.meta.id === pending.designVersionId);
        const designOf = async (v: typeof live) =>
          v ? designParts(await api<DesignVersion>(`/study/${study}/design/${v.meta.id}`)) : { items: [] };
        return result({
          liveVersion: live?.version ?? null,
          draftVersion: draft?.version ?? null,
          design: draft ? diffDesigns(await designOf(live), await designOf(draft)) : "no changes",
          units: pending.units,
        });
      } catch (err) {
        return failure(err);
      }
    },
  );
}

/** At most this many units per get_units call. */
const MAX_UNITS = 20;

/** The units' data, with units:read (where the study's AI policy lets AI read unit data). */
function getUnitsTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "get_units",
    {
      title: "Get units",
      description: `Up to ${MAX_UNITS} units by your unit ids, with their data as it is now (the draft: coders get it when it is deployed) and whether a coder answered about it. Or, with versions (as get_unit_answers gives them), those versions of units as coders saw them: a unit changed after coders saw it keeps what they saw as its earlier versions. Needs the study's AI policy to let AI read unit data.`,
      inputSchema: {
        studyId,
        units: z
          .array(z.string())
          .max(MAX_UNITS)
          .optional()
          .describe("Your unit ids (the units' id column): the units as they are now"),
        versions: z
          .array(z.number().int().positive())
          .max(MAX_UNITS)
          .optional()
          .describe("Unit versions, as get_unit_answers gives them: the units as those coders saw them"),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ studyId: study, units = [], versions = [] }) => {
      try {
        if (units.length === 0 && versions.length === 0)
          return failure(new Error("Give units (your unit ids), versions, or both"));
        const wanted = [...new Set(units)];
        const [current, seen] = await Promise.all([
          wanted.length
            ? api<UnitPage>(`/study/${study}/units/page?${unitsQuery({ units: wanted }, { limit: MAX_UNITS })}`)
            : null,
          versions.length
            ? api<UnitVersionPage>(`/study/${study}/unit-versions?${unitsQuery({ unitVersions: versions })}`)
            : null,
        ]);
        const found = new Set(current?.units.map((u) => u.externalId));
        const shown = new Set(seen?.versions.map((v) => v.id));
        return result({
          ...(current
            ? { units: current.units.map((u) => ({ unit: u.externalId, data: u.data, coded: u.coded })) }
            : {}),
          ...(seen
            ? {
                versions: seen.versions.map((v) => ({
                  version: v.id,
                  unit: v.externalId,
                  data: v.data,
                  firstShown: v.created,
                })),
              }
            : {}),
          ...(found.size < wanted.length ? { notFound: wanted.filter((u) => !found.has(u)) } : {}),
          ...(shown.size < versions.length ? { versionsNotFound: versions.filter((v) => !shown.has(v)) } : {}),
        });
      } catch (err) {
        return failure(err);
      }
    },
  );
}

/** The study's coders, by coder id and pseudonym (`listCoders` without details). */
function listCodersTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "list_coders",
    {
      title: "List coders",
      description:
        "A study's coders by their coder id (random, the id coder_set uses) and pseudonym, never who they are: how they joined (invited or signup: they sign in; participant_id or public: by the link), how they get units (all, own, divided), whether they are blocked, their units (assigned in the deployed and the draft coder_set, done, remaining) and sessions.",
      inputSchema: { studyId },
      annotations: { readOnlyHint: true },
    },
    async ({ studyId: study }) => {
      try {
        const list = await api<CoderList>(`/study/${study}/coders`);
        return result({
          // Picked one by one: never names, email addresses or participant ids
          coders: list.coders.map((c) => ({
            coder: c.coder,
            joinedBy: c.joinedBy,
            distribution: c.distribution,
            blocked: c.blockedAt !== null,
            pseudonym: c.pseudonym,
            assigned: c.assigned,
            assignedDraft: c.assignedDraft,
            done: c.done,
            remaining: c.remaining,
            sessions: c.sessions,
            lastActive: c.lastActive,
          })),
          more: list.next !== undefined,
          unassignedUnits: list.unassigned,
        });
      } catch (err) {
        return failure(err);
      }
    },
  );
}

/** A stored design as tools give and take it. */
export const designParts = (design: DesignVersion) => ({
  public: design.public,
  session: design.session,
  units: design.units,
  items: design.items as unknown[],
});
