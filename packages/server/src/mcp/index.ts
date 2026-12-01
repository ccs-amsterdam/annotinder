import { Hono } from "hono";
import { cors } from "hono/cors";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { RELEASE, designJsonSchema } from "@annotinder/contracts";
import type { Env, Server } from "../context.js";
import { baseUrl, resourceMetadataUrl } from "../oauth.js";
import { userForKey } from "../shared/accounts.js";
import { registerWriteTools } from "./writeTools.js";
import { defaultGuideDir, loadGuide, type GuideDoc } from "./guide.js";
import { ApiError, registerTools, type ApiInit, type ResearcherApi } from "./tools.js";

// The MCP endpoint (docs/api/mcp.md): AI assistants set up studies for the
// researcher whose API key they have (a key made on the consent page,
// oauth.ts, or by hand). Streamable HTTP without streams or sessions
// (`@modelcontextprotocol/sdk`): every request is one JSON-RPC message with
// one JSON answer, and gets a new MCP server with the tools the key's
// scopes allow.
//
// The tools call the researcher API inside this process, with the same key
// (`via: "mcp"`, researcher/auth.ts), so roles, scopes, suspension and
// limits are the same as for the web client and scripts.

/** Sends a request through the whole app, with these bindings (app.ts). */
export type InternalFetch = (request: Request, env: Record<string, unknown>) => Response | Promise<Response>;

const INSTRUCTIONS = `This server is AnnoTinder, a tool for annotation and survey studies. You act for one researcher, in the studies they have a role in. You never see unit texts, answers or who the coders are.

Reading: list_studies, then for a study get_study_overview (where it stands, in counts), get_design and list_design_versions (what coders do), get_units_summary (the unit fields and how many units there are), and diff_draft_vs_live (what deploying would change).

Before writing or explaining a design, read the JSON Schema (resource annotinder://schema/design) and the help topics (annotinder://help/...); the glossary (annotinder://glossary) explains the terms. A study's design has versions (v1, v2, ...); the latest is a draft until the researcher deploys it, and coders get the deployed (live) version.

Setting up a study (if the key allows writing): check the design with validate_design, then create_study (the design and up to 200 units), add_units for the rest (batches of at most 200, with stable ids; a failed batch can be sent again with overwrite: true), and set_sets for columns with a role. To change a design: get_design, change it, and save_design_draft with the revision get_design gave. Everything you write is a draft: the researcher adds coders and deploys in AnnoTinder. Don't ask for coders' names or email addresses.`;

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

  app.post("/mcp", async (c) => {
    const key = /^Bearer (.+)$/.exec(c.req.header("authorization") ?? "")?.[1]?.trim();
    const user = key ? await userForKey(server.db, key) : null;
    if (!key || !user) {
      // Where to get a key (RFC 9728); an expired or revoked one: connect again
      const error = key ? "invalid_token" : "invalid_request";
      const description = key ? "The API key is not valid: it expired or was revoked" : "An API key is required";
      c.header(
        "www-authenticate",
        `Bearer resource_metadata="${resourceMetadataUrl(baseUrl(server, c))}", error="${error}", error_description="${description}"`,
      );
      return c.json({ error, error_description: description }, 401);
    }

    const api: ResearcherApi = async <T>(path: string, init: ApiInit = {}) => {
      const request = new Request(new URL(`/api${path}`, c.req.url), {
        method: init.method ?? "GET",
        headers: {
          authorization: `Bearer ${key}`,
          ...(init.body !== undefined ? { "content-type": "application/json" } : {}),
        },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      });
      const res = await internal(request, { ...(c.env as Record<string, unknown> | undefined), mcp: true });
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

    const mcp = new McpServer(
      { name: "annotinder", title: "AnnoTinder", version: RELEASE },
      { instructions: INSTRUCTIONS },
    );
    registerTools(mcp, api, user.scopes);
    if (user.scopes.includes("studies:write")) registerWriteTools(mcp, api);
    registerResources(mcp, guide);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await mcp.connect(transport);
    return transport.handleRequest(c.req.raw);
  });

  return app;
}
