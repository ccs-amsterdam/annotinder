import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { CoderSignupSchema, type CoderSet, type StudyResponse } from "@annotinder/contracts";
import { failure, result, studyId, type ResearcherApi } from "./tools.js";

// Coder sets given to expert coders, live (docs/plans/coders-and-distribution.md
// §4.5), and the study's sign-up settings (§4.6). Live: coders get them
// without a deploy. Coders by their coder id, never who they are.

const setName = z.string().min(1).describe("The set's name in coder_set, as list_coder_sets shows it");

/** The coder set tools (`studies:write`): list them, give one to a coder, split off what a coder hasn't got. */
export function registerCoderSetTools(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "list_coder_sets",
    {
      title: "List coder sets",
      description:
        "The study's sets of coder_set with their coder (coder id, null: nobody), their units (deployed and in the draft), whether their coder started them, and how many units the coder finished.",
      inputSchema: { studyId },
      annotations: { readOnlyHint: true },
    },
    async ({ studyId: study }) => {
      try {
        return result({ sets: await api<CoderSet[]>(`/study/${study}/coder-sets`) });
      } catch (err) {
        return failure(err);
      }
    },
  );
  assignTool(server, api);
  splitTool(server, api);
}

function assignTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "assign_coder_set",
    {
      title: "Give a coder set to a coder",
      description:
        "Gives a set of coder_set to an expert coder (their coder id, from list_coders), or takes it back (coder null). Live: the coder gets its units right away, after the sets they have. A set its coder started stays theirs (409 set_started): split_coder_set makes a new set of the units they haven't got yet.",
      inputSchema: { studyId, set: setName, coder: z.string().nullable() },
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    async ({ studyId: study, set, coder }) => {
      try {
        const path = `/study/${study}/coder-sets/${encodeURIComponent(set)}`;
        return result(await api<CoderSet>(path, { method: "PUT", body: { coder } }));
      } catch (err) {
        return failure(err);
      }
    },
  );
}

function splitTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "split_coder_set",
    {
      title: "Split off a coder set's units its coder hasn't got",
      description:
        "For a set its coder started: the units the coder hasn't got yet become a new set without a coder (returned), to give to another coder with assign_coder_set. Live.",
      inputSchema: { studyId, set: setName },
      annotations: { destructiveHint: true },
    },
    async ({ studyId: study, set }) => {
      try {
        const path = `/study/${study}/coder-sets/${encodeURIComponent(set)}/split`;
        return result(await api<CoderSet>(path, { method: "POST" }));
      } catch (err) {
        return failure(err);
      }
    },
  );
}

/**
 * The study's sign-up settings (`studies:deploy`: like a deploy, they change
 * who can code, right away).
 */
export function registerSignupTool(server: McpServer, api: ResearcherApi): void {
  server.registerTool(
    "set_coder_signup",
    {
      title: "Set coder sign-up and more sets",
      description:
        "Expert coders who sign themselves up and coder sets handed out as coders come, live. open: anyone who signs in on the study's link becomes an expert coder (emailDomain: only that domain and its subdomains; maxCoders: at most that many expert coders). moreSets: coders who finish can code another set. With either, a coder without a set gets the next set nobody has. idleHours: a set its coder didn't start goes back after that many hours without activity (null: never). Fields left out stay as they are. Confirm the change with the researcher first: it decides who can code. Returns the settings.",
      inputSchema: { studyId, coderSignup: CoderSignupSchema.partial() },
      annotations: { destructiveHint: true, idempotentHint: true },
    },
    async ({ studyId: study, coderSignup }) => {
      try {
        const current = await api<StudyResponse>(`/study/${study}`);
        const body = { name: current.name, coderSignup: { ...current.coderSignup, ...coderSignup } };
        const saved = await api<StudyResponse>(`/study/${study}`, { method: "PUT", body });
        return result({ coderSignup: saved.coderSignup });
      } catch (err) {
        return failure(err);
      }
    },
  );
}
