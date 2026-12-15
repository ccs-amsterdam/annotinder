import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  DesignWriteSchema,
  DistributionSchema,
  ROLE_COLUMNS,
  StudyKindSchema,
  UnitDataSchema,
  designItems,
  validateDesignItems,
  type DesignVersion,
  type DistributionResponse,
  type SessionSpec,
  type PublicInfo,
  type SetGroupResponse,
  type StudyResponse,
  type UnitField,
  type UnitResponse,
} from "@annotinder/contracts";
import { ApiError, failure, result, studyId, unitIds, versionsOf, type ResearcherApi } from "./tools.js";

// The MCP tools that change studies (docs/api/mcp.md), for keys with
// studies:write: creating a study, saving the design's draft, adding units
// and sets, and which units coders get. Like the read tools, they call the researcher API as the key's
// researcher (roles, limits and validation as for any script) and answer
// with counts and ids, never the units' data. Nothing is deployed: coders
// get what the researcher deploys in the web client.

/** A design as get_design gives it, and as these tools take it. */
const design = z
  .object({
    items: z
      .array(z.record(z.string(), z.unknown()))
      .describe(
        "The items: coder blocks (survey questions, Random groups, branches, end items) and unit loops (not the Study entry)",
      ),
    session: z
      .record(z.string(), z.unknown())
      .optional()
      .describe("The URL parameters, the normal end and the display; left out: as it was"),
    public: z.record(z.string(), z.unknown()).nullable().optional().describe("What coders see about the study"),
    units: z
      .object({ fields: z.array(z.record(z.string(), z.unknown())) })
      .optional()
      .describe("The declared unit fields; left out: as they are (uploads add fields)"),
  })
  .describe("A design in the format of the resource annotinder://schema/design, as get_design returns it");
type DesignInput = z.infer<typeof design>;

const units = z
  .array(
    z.object({
      id: z.string().min(1).describe("Your id for the unit (e.g. the CSV's id column)"),
      data: UnitDataSchema,
    }),
  )
  .max(200)
  .describe(
    "At most 200 units: their id and fields (every unit the same fields, e.g. a CSV's columns; null for empty). A column with a role (coder_set, test_set, ...) assigns the unit to that set.",
  );
const setsInput = z
  .array(
    z.object({
      name: z.string().min(1).describe("The set's name (for coder_set: a coder's id)"),
      units: z.array(z.string()).describe("The units' ids (as given to add_units)"),
      ordered: z.boolean().optional().describe("Coders get the units in this order"),
    }),
  )
  .describe("The column's sets, replacing what it had");

/** What validation says about a design: errors (block deploying) and warnings, by where they are. */
function check(input: DesignInput, study: StudyResponse | null) {
  const shape = DesignWriteSchema.safeParse({ ...input, items: [] });
  const issues: { path: string; message: string; warning?: true }[] = shape.success
    ? []
    : shape.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
  const items = designItems({
    items: input.items,
    session: (input.session as SessionSpec | undefined) ?? null,
    public: (input.public as PublicInfo | null | undefined) ?? null,
  });
  for (const issue of validateDesignItems(items, study?.participantParam ?? null)) {
    // The Study entry is first among the items validation sees
    const [at, ...rest] = issue.path;
    const path = at === 0 ? ["session", ...rest] : typeof at === "number" ? ["items", at - 1, ...rest] : issue.path;
    issues.push({ path: path.join("."), message: issue.message, ...(issue.warning ? { warning: true as const } : {}) });
  }
  const asks = input.items.length > 0;
  return {
    valid: asks && !issues.some((i) => !i.warning),
    issues: asks ? issues : [...issues, { path: "items", message: "A design needs at least one item" }],
  };
}

/** The design as the routes take it (`DesignWriteSchema`). */
const designBody = (input: DesignInput) => ({
  items: input.items,
  ...(input.session ? { session: input.session } : {}),
  ...(input.public !== undefined ? { public: input.public } : {}),
  ...(input.units ? { units: input.units } : {}),
});

/** The unit fields, without descriptions: what a model needs to fit its next batch. */
const fieldsOf = (fields: UnitField[]) => fields.map((f) => ({ name: f.name, type: f.type }));

export function registerWriteTools(server: McpServer, api: ResearcherApi): void {
  validateDesignTool(server, api);
  saveDesignDraftTool(server, api);
  addUnitsTool(server, api);
  setSetsTool(server, api);
}

function validateDesignTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "validate_design",
    {
      title: "Validate a design",
      description:
        "Checks a design without saving it: the errors that keep it from being deployed and the warnings, each with where it is (e.g. items.2.variable). With a studyId, also what depends on who codes in the study (its coders).",
      inputSchema: { design, studyId: studyId.optional() },
      annotations: { readOnlyHint: true },
    },
    async ({ design: input, studyId: study }) => {
      try {
        return result(check(input, study ? await api<StudyResponse>(`/study/${study}`) : null));
      } catch (err) {
        return failure(err);
      }
    },
  );
}

function saveDesignDraftTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "save_design_draft",
    {
      title: "Save the design draft",
      description:
        "Saves the whole design (all items, as get_design returns it, with your changes) as the study's draft. Coders keep getting the live version until the researcher deploys the draft in AnnoTinder. If there is a draft, pass the revision get_design gave, so changes saved since (e.g. in the web editor) aren't overwritten. Returns the version, its new revision, and the validation errors and warnings: a draft may be saved with errors, but can't be deployed with them.",
      inputSchema: {
        studyId,
        design,
        revision: z
          .number()
          .int()
          .positive()
          .optional()
          .describe("The draft's revision, as get_design returned it (required when there is a draft)"),
        note: z.string().max(1000).optional().describe('What changed, e.g. "Added a sentiment question"'),
      },
      annotations: { destructiveHint: false },
    },
    async ({ studyId: study, design: input, revision, note }) => {
      try {
        const [versions, studyNow] = await Promise.all([versionsOf(api, study), api<StudyResponse>(`/study/${study}`)]);
        const draft = versions.find((v) => v.status === "draft");
        if (draft && revision === undefined)
          return failure(
            new ApiError(
              400,
              `There is a draft (v${draft.version}, revision ${draft.meta.revision}): call get_design for it, make your changes to it, and pass its revision`,
            ),
          );
        const saved = draft
          ? await api<DesignVersion>(`/study/${study}/design/${draft.meta.id}`, {
              method: "PUT",
              body: { ...designBody(input), note: note ?? draft.meta.note ?? undefined, revision },
            })
          : await api<DesignVersion>(`/study/${study}/design`, {
              method: "POST",
              body: { ...designBody(input), ...(note ? { note } : {}) },
            });
        return result({
          version: draft?.version ?? versions.length + 1,
          status: "draft",
          revision: saved.revision,
          ...check(input, studyNow),
        });
      } catch (err) {
        return failure(withoutWhoSaved(err));
      }
    },
  );
}

/** A design conflict without the route's message, which names who saved: not for an assistant. */
function withoutWhoSaved(err: unknown): unknown {
  if (!(err instanceof ApiError && err.code === "design_conflict")) return err;
  const now = (err.body as { revision?: number } | undefined)?.revision;
  return new ApiError(
    409,
    `The draft was saved by someone else since you read it${now ? ` (now revision ${now})` : ""}: call get_design, merge your changes into it, and save again`,
  );
}

function addUnitsTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "add_units",
    {
      title: "Add units",
      description:
        "Adds up to 200 units to the study's draft (call again for more): each with your id and its fields. All or nothing: if one unit doesn't fit (fields, types), none is added. A unit whose id exists is refused unless overwrite is true, so a batch can be sent again safely with overwrite. Units reach coders when the researcher deploys. Returns how many were saved and the unit fields, never the units.",
      inputSchema: {
        studyId,
        units,
        overwrite: z.boolean().optional().describe("Replace units with the same id (not ones coders answered)"),
        overwriteCoded: z
          .boolean()
          .optional()
          .describe("Also replace units coders answered (their answers keep the text they saw)"),
      },
      annotations: { destructiveHint: false },
    },
    async ({ studyId: study, units: given, overwrite, overwriteCoded }) => {
      try {
        const saved = await api<UnitResponse[]>(`/study/${study}/units`, {
          method: "POST",
          body: {
            units: given.map((u) => ({ externalId: u.id, data: u.data })),
            ...(overwrite ? { overwrite } : {}),
            ...(overwriteCoded ? { overwriteCoded } : {}),
          },
        });
        const [fields, all] = await Promise.all([
          api<UnitField[]>(`/study/${study}/units/fields`),
          unitIds(api, study),
        ]);
        return result({ saved: saved.length, unitsInDraft: all.size, fields: fieldsOf(fields) });
      } catch (err) {
        return failure(err);
      }
    },
  );
}

/** A column stored as sets: one with a role, or a crowd's group set. */
const setColumn = z
  .string()
  .min(1)
  .describe(`A column with a role (${ROLE_COLUMNS.join(", ")}), or a crowd's group set by its name`);

function setSetsTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "set_sets",
    {
      title: "Set a column's sets",
      description:
        "Sets which units are in which set for a column with a role (e.g. coder_set: the units per coder; test_set: overlap and practice units) or a crowd's group set (its groups' units; a unit in none is for every group), by the units' ids, replacing what the column had in the draft. coder_set names the study's coders by their coder id (list_coders, or as the researcher gives them); the researcher adds coders in AnnoTinder. Returns the number of units per set.",
      inputSchema: { studyId, column: setColumn, sets: setsInput },
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    async ({ studyId: study, column, sets }) => {
      try {
        const ids = await unitIds(api, study);
        const unknown = [...new Set(sets.flatMap((s) => s.units).filter((u) => !ids.has(u)))];
        if (unknown.length)
          return failure(
            new ApiError(
              400,
              `${unknown.length} unit id(s) are not in the study, e.g. ${unknown.slice(0, 5).join(", ")}: add them with add_units first`,
            ),
          );
        const stored = await api<SetGroupResponse>(`/study/${study}/sets/${column}`, {
          method: "PUT",
          body: {
            sets: sets.map((s) => ({ name: s.name, unitIds: s.units.map((u) => ids.get(u)!), ordered: !!s.ordered })),
          },
        });
        return result({ column, sets: stored.sets.map((s) => ({ name: s.name, units: s.unitIds.length })) });
      } catch (err) {
        return failure(err);
      }
    },
  );
  setDistributionTool(server, api);
}

/** Which units coders get (contracts `DistributionSchema`): the draft, applied by the next deploy. */
function setDistributionTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "set_distribution",
    {
      title: "Set which units coders get",
      description:
        "Sets how coders get units (the Coders page), in the draft: the next deploy applies it. One way for every coder, of the study's kind: a team's coders get the units of their coder set (mode own: coder_set, the researchers assign them; codersPerUnit, default 1: the most coders the Coders page assigns a unit to) or units divided automatically (divided); switching a team between own and divided leaves each coder's coder set with only the units they coded; a crowd's every unit (all) or units divided automatically (divided); another mode is refused (400). divided: units are divided among coders while they code, with divide's numbers (codersPerUnit min/max, unitsPerCoder min/max, batchSize, leaseSeconds). Units go out in one random order: first the units of a rolling window, the first batchSize units that still need coders (codersPerUnit.min, leases count), the least coded first; without batchSize one window of all units (every unit gets a coder before any gets a second; least biased), with it units are done along the way, so stopping early leaves usable data. Once no unit needs coders, coders get units up to codersPerUnit.max, the least coded first (without max, a unit with its coders is done). When a unit is done otherwise (coders agree, it is irrelevant) is a stop item in the design's unit block (type stop), not a number here. Random groups whose groups get the units of condition sets narrow each coder's units, in every mode, to those of their groups' sets and those without a condition set. Returns the draft and what is deployed.",
      inputSchema: { studyId, distribution: DistributionSchema },
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    async ({ studyId: study, distribution }) => {
      try {
        await api(`/study/${study}/distribution`, { method: "PUT", body: { distribution } });
        return result(await api<DistributionResponse>(`/study/${study}/distribution`));
      } catch (err) {
        return failure(err);
      }
    },
  );
}

/** With studies:create: a new study, with its design and units (never coders, never deployed). */
export function registerCreateTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "create_study",
    {
      title: "Create a study",
      description:
        "Creates a study owned by the researcher, with who its coders are (kind: team, coders the researchers add who sign in; crowd, anyone with the study's link; fixed once made: ask the researcher which), its design (a draft) and optionally its first units (at most 200; add more with add_units) and sets. Coders are added, and the study deployed, by the researcher in AnnoTinder. Returns the study's id and the design's validation errors and warnings.",
      inputSchema: {
        name: z.string().min(1).max(200).describe("The study's name"),
        kind: StudyKindSchema.describe("Who the coders are: team or crowd"),
        design,
        units: units.optional(),
        sets: z
          .array(z.object({ column: setColumn, sets: setsInput }))
          .optional()
          .describe("Columns with a role and group sets, with their sets, by the units' ids"),
        note: z.string().max(1000).optional().describe("A note on the first design version"),
      },
      annotations: { destructiveHint: false, idempotentHint: false },
    },
    async ({ name, kind, design: input, units: given, sets, note }) => {
      try {
        const study = await api<StudyResponse>("/study/from-recipe", {
          method: "POST",
          body: {
            name,
            kind,
            units: given ?? [],
            sets: sets ?? [],
            // Never coders or a deploy from an assistant (docs/api/mcp.md)
            coders: [],
            deploy: false,
            design: {
              ...designBody(input),
              public: input.public ?? undefined,
              ...(note ? { note } : {}),
            },
          },
        });
        return result({
          studyId: study.id,
          name: study.name,
          units: given?.length ?? 0,
          version: 1,
          status: "draft",
          ...check(input, null),
        });
      } catch (err) {
        return failure(err);
      }
    },
  );
}
