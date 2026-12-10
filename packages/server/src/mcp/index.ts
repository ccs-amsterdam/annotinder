import { Hono, type Context } from "hono";
import { cors } from "hono/cors";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { RELEASE, designJsonSchema } from "@annotinder/contracts";
import type { Env, Server } from "../context.js";
import { baseUrl, resourceMetadataUrl } from "../oauth.js";
import { userForKey } from "../shared/accounts.js";
import { recordedAddress } from "../shared/clientAddress.js";
import { isActivity } from "../shared/sessions.js";
import { registerDeployTools } from "./deployTools.js";
import { registerCoderSetTools, registerSignupTool } from "./coderSetTools.js";
import { registerResultTools } from "./resultTools.js";
import { registerCreateTool, registerWriteTools } from "./writeTools.js";
import { defaultGuideDir, loadGuide, type GuideDoc } from "./guide.js";
import { ApiError, registerTools, type ApiInit, type ResearcherApi } from "./tools.js";

// The MCP endpoint (docs/api/mcp.md): AI assistants set up studies for the
// researcher whose MCP key they have (made on the consent page, oauth.ts;
// API keys work on the API, not here). Streamable HTTP without streams or sessions
// (`@modelcontextprotocol/sdk`): every request is one JSON-RPC message with
// one JSON answer, and gets a new MCP server with the tools the key's
// scopes allow.
//
// The tools call the researcher API inside this process, with the same key
// (`via: "mcp"`, researcher/auth.ts), so roles, scopes, suspension and
// limits are the same as for the web client and scripts.

/** Sends a request through the whole app, with these bindings (app.ts). */
export type InternalFetch = (request: Request, env: Record<string, unknown>) => Response | Promise<Response>;

const INSTRUCTIONS = `This server is AnnoTinder, a tool for annotation and survey studies. You act for one researcher, in the studies they have a role in (and their key reaches). You never see who the coders are: coders are known by their coder id (random, e.g. k7mz2xqa) and a pseudonym. Unit texts and the answers' own values are not given to you.

Reading: list_studies, then for a study get_study_overview (where it stands, in counts), get_design and list_design_versions (what coders do), get_units_summary (the unit fields and how many units there are), and diff_draft_vs_live (what deploying would change). While coders work: get_progress (per coder and per unit loop), get_answer_counts (how often each option was chosen), get_agreement (how much coders agree, per question) and list_disagreements (the units coders disagree on most); where the study's AI policy lets AI read answers, get_unit_answers (every coder's answers on units you name, and which version of a unit each saw where that differs; never the units themselves); where it lets AI read unit data, get_units (the units' data now, or the versions coders saw).

Before writing or explaining a design, read the JSON Schema (resource annotinder://schema/design) and the help topics (annotinder://help/...); the glossary (annotinder://glossary) explains the terms. A study's design has versions (v1, v2, ...); the latest is a draft until the researcher deploys it, and coders get the deployed (live) version.

Setting up a study (if the key allows writing): check the design with validate_design, then create_study (the design and up to 200 units), add_units for the rest (batches of at most 200, with stable ids; a failed batch can be sent again with overwrite: true), and set_sets for columns with a role. To change a design: get_design, change it, and save_design_draft with the revision get_design gave. Everything you write is a draft until it is deployed. Coders are added by the researcher in AnnoTinder; don't ask for coders' names or email addresses. coder_set's sets are named sets (e.g. set01), given to coders live: list_coder_sets shows who has which, assign_coder_set gives one to a coder (by coder id) or takes it back, and split_coder_set makes a new set of the units a coder who started a set hasn't got yet (a set named after a coder is theirs). These reach coders right away, without a deploy: ask the researcher first.

Deploying (if the key allows it): deploy_study makes the draft live for coders. Call it first without confirm: a dry run that deploys nothing. Always show the researcher what it says will happen and every warning, explaining what each means for the coders, and deploy (the same call with confirm) only after the researcher explicitly agrees to the plan you showed; never on your own initiative, and never in the same turn as the dry run. A request to deploy made before the researcher saw the plan (also "deploy as is") is not that agreement. With no warnings, still say what happens and wait for their reply. The first deploy fixes for good who codes (expert coders or a crowd). If the deploy answers that things changed, show the new plan and ask again. The reopen time and the message for returning coders are study settings in AnnoTinder, which deploy_study leaves as they are. pause_study pauses or resumes a deployed study: ask first. set_coder_signup changes, right away, whether expert coders sign themselves up and get sets as they come: ask first.`;

/** Why a request to the MCP endpoint has no access (401). */
const UNAUTHORIZED = {
  invalid_request: "An MCP key is required: connect the assistant through OAuth",
  invalid_token: "The key is not valid: it expired or was revoked. Connect again",
  wrong_audience:
    "This is an API key: it works on the API, not here. Connect the assistant through OAuth for an MCP key",
};

/** The resources: the design's JSON Schema, and the help about designing (guide.ts). */
function registerResources(mcp: McpServer, guide: GuideDoc[]): void {
  mcp.registerResource(
    "design-schema",
    "annotinder://schema/design",
    {
      title: "Design JSON Schema",
      description: "The JSON Schema of a design ({ public, session, items }), as get_design returns it",
      mimeType: "application/schema+json",
    },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: "application/schema+json", text: JSON.stringify(designJsonSchema()) }],
    }),
  );
  for (const doc of guide)
    mcp.registerResource(
      doc.name,
      doc.uri,
      { title: doc.title, description: doc.description, mimeType: "text/markdown" },
      async (uri) => ({
        contents: [{ uri: uri.href, mimeType: "text/markdown", text: doc.text }],
      }),
    );
}

export function mcpRoutes(server: Server, internal: InternalFetch, guideDir: string | undefined): Hono<Env> {
  const app = new Hono<Env>();
  const guide = loadGuide(guideDir ?? defaultGuideDir());
  // Assistants call from their own origins, with a key (no cookies)
  app.use("/mcp", cors({ exposeHeaders: ["WWW-Authenticate"] }));
  // No server-sent streams or sessions: only POST
  app.on(["GET", "DELETE"], "/mcp", (c) => {
    c.header("allow", "POST");
    return c.json({ error: "Only POST: this server keeps no sessions or streams" }, 405);
  });

  /** 401, with where to get an MCP key (RFC 9728): none, one that expired or was revoked, or an API key. */
  const unauthorized = (c: Context, why: keyof typeof UNAUTHORIZED) => {
    const error = why === "invalid_request" ? "invalid_request" : "invalid_token";
    const description = UNAUTHORIZED[why];
    const metadata = resourceMetadataUrl(baseUrl(server, c), "mcp");
    c.header(
      "www-authenticate",
      `Bearer resource_metadata="${metadata}", error="${error}", error_description="${description}"`,
    );
    return c.json({ error, error_description: description, ...(why === error ? {} : { code: why }) }, 401);
  };

  app.post("/mcp", async (c) => {
    const key = /^Bearer (.+)$/.exec(c.req.header("authorization") ?? "")?.[1]?.trim();
    const user = key ? await userForKey(server.db, key) : null;
    if (!key || !user) return unauthorized(c, key ? "invalid_token" : "invalid_request");
    // Only MCP keys: an API key (made by hand, or through OAuth for the API) is for the API
    if (user.audience !== "mcp") return unauthorized(c, "wrong_audience");

    // The call is one request of the key (its activity, shared/keyUsage.ts), a write if it changed
    // something; the requests inside the server carry its client address (shared/clientAddress.ts)
    const address = recordedAddress(c, server.trustProxy);
    let wrote = false;
    const api: ResearcherApi = async <T>(path: string, init: ApiInit = {}) => {
      const request = new Request(new URL(`/api${path}`, c.req.url), {
        method: init.method ?? "GET",
        headers: {
          authorization: `Bearer ${key}`,
          ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
        },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      });
      const env = { ...(c.env as Record<string, unknown> | undefined), mcp: true, address };
      const res = await internal(request, env);
      if (res.ok && isActivity(request.method)) wrote = true;
      const body = (await res.json().catch(() => null)) as { error?: unknown; code?: unknown } | null;
      if (!res.ok)
        throw new ApiError(
          res.status,
          typeof body?.error === "string" ? body.error : `${res.status} ${res.statusText}`,
          typeof body?.code === "string" ? body.code : undefined,
          body,
        );
      return body as T;
    };

    // The icon clients show for this server (client public/: the favicon, as PNG and SVG)
    const base = baseUrl(server, c);
    const icons = [
      { src: `${base}/icon-192.png`, mimeType: "image/png", sizes: ["192x192"] },
      { src: `${base}/icon-512.png`, mimeType: "image/png", sizes: ["512x512"] },
      { src: `${base}/favicon.svg`, mimeType: "image/svg+xml", sizes: ["any"] },
    ];
    const mcp = new McpServer(
      { name: "annotinder", title: "AnnoTinder", version: RELEASE, icons },
      { instructions: INSTRUCTIONS },
    );
    registerTools(mcp, api, user.scopes);
    if (user.scopes.includes("studies:read")) registerResultTools(mcp, api, user.scopes);
    if (user.scopes.includes("studies:write")) {
      registerWriteTools(mcp, api);
      registerCoderSetTools(mcp, api);
    }
    if (user.scopes.includes("studies:create")) registerCreateTool(mcp, api);
    if (user.scopes.includes("studies:deploy")) {
      registerDeployTools(mcp, api);
      registerSignupTool(mcp, api);
    }
    registerResources(mcp, guide);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await mcp.connect(transport);
    try {
      return await transport.handleRequest(c.req.raw);
    } finally {
      await server.keyUsage.record(user.keyId, { write: wrote, address });
    }
  });

  return app;
}
