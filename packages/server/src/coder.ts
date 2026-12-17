import { Hono, type Context } from "hono";
import { coderStream } from "./coderStream.js";
import { isPreviewId } from "./runtime/registry.js";
import {
  coderGroups,
  DeletionKeySchema,
  EndSessionSchema,
  DisplayEntrySchema,
  NextUnitQuerySchema,
  PostCoderVariablesSchema,
  PostUnitVariablesSchema,
  RedeemContinueSchema,
  type SignIn,
} from "@annotinder/contracts";
import type { Server } from "./context.js";
import { HttpError } from "./shared/http.js";
import { deviceDetails } from "./shared/devices.js";
import { coderStudies } from "./shared/coderStudies.js";
import { and, eq } from "drizzle-orm";
import { sessionDevices, coderSessions } from "./db/schema/index.js";
import { coderKey, newDeviceId, nothingHere, readDevice, requireClientHeader, writeDevice } from "./runtime/session.js";
import {
  participantFromUrl,
  loadRuntime,
  proofOf,
  closedGuard,
  resolveRequestCoder,
  urlParamsOf,
  verifiedLogin,
  versionGuard,
} from "./runtime/requestCoder.js";
import { claimInvalid } from "./shared/claimLinks.js";
import { checkJoin, join } from "./shared/joining.js";
import { rateLimit } from "./shared/rateLimit.js";
import type { Coder, DeploymentRuntime } from "./runtime/runtime.js";
import { idParam, parseJson } from "./shared/request.js";

/** The runtime of the deployment a deletion key is of (404 `deletion_key_invalid`: of none here). */
async function admitDeletion(server: Server, deploymentId: string, key: string): Promise<DeploymentRuntime> {
  try {
    const runtime = await server.deployments.admit(deploymentId, { deletionKey: key });
    await runtime.refresh();
    return runtime;
  } catch (error) {
    if (error instanceof HttpError && [401, 404].includes(error.status))
      throw new HttpError(404, "This link doesn't work", "deletion_key_invalid");
    throw error;
  }
}

export interface CoderEnv {
  /** `deviceId`: the device's row (`session_devices`; null in previews). `signIn`: how signing in stands in the session. */
  Variables: {
    runtime: DeploymentRuntime;
    coder: Coder;
    deviceId: number | null;
    signIn: SignIn;
  };
}

/**
 * Admits a request of a coder (`CoderEnv`): the deployment's runtime, the version
 * the client works with, the coder. Whether it started the session.
 */
async function admitCoder(server: Server, c: Context<CoderEnv>, options?: { start?: boolean }): Promise<boolean> {
  requireClientHeader(c);
  const runtime = await loadRuntime(server, c, await proofOf(server, c));
  versionGuard(c, runtime);
  const { coder, deviceId, signIn, newSession } = await resolveRequestCoder(server, c, runtime, options);
  closedGuard(c, runtime, coder);
  c.set("runtime", runtime);
  c.set("coder", coder);
  c.set("deviceId", deviceId);
  c.set("signIn", signIn);
  return newSession;
}

/** A device's claim (`/claim`): the join request with the device's key, and the login that claims. */
async function deviceClaim(server: Server, c: Context) {
  requireClientHeader(c);
  const login = await verifiedLogin(server, c, "go on in this study");
  const deployment = c.req.param("deployment")!;
  const device = readDevice(c);
  if (!device || isPreviewId(deployment)) throw claimInvalid();
  return { request: { deployment, deviceKey: await coderKey(device, deployment) }, login };
}

/**
 * The coder API (contracts `coderEndpoints`, docs/api/coder.md), under
 * `/d/<deploymentId>`: the study's public id, or `<publicId>.preview`. The client's
 * `HttpCoderApi` uses `/d/<deploymentId>` as its base URL.
 *
 * No CORS: the client is served from this server's origin, so the browser
 * refuses cross-origin calls that carry the required header.
 */
export function coderApi(server: Server): Hono {
  const app = new Hono();

  // Redeeming a continue link: this device joins the session. Its keys: for
  // coming back without a link, and (with a participant id) with the
  // coder's link.
  app.post("/continue/redeem", async (c) => {
    requireClientHeader(c);
    const body = await parseJson(c, RedeemContinueSchema);
    const deploymentId = c.req.param("deployment")!;
    const runtime = await server.deployments.admit(deploymentId, { continueToken: body.token });
    // A suspended or deleted study (stamp changed in another process) takes no new devices.
    await runtime.refresh();
    const device = readDevice(c) ?? newDeviceId();
    await runtime.redeemContinueLink(
      body.token,
      async (coder) => [
        ...new Set([await coderKey(device, deploymentId), await coderKey(device, deploymentId, coder)]),
      ],
      deviceDetails(c.req.header("user-agent")),
    );
    writeDevice(c, device);
    return c.json({});
  });

  // A coder who quit asks for their answers to be deleted, with the session's
  // deletion key: no session needed. Counted as asking for a new session.
  app.post("/deletion", async (c) => {
    requireClientHeader(c);
    const body = await parseJson(c, DeletionKeySchema);
    await server.rateLimiter?.countAddress("newSessions", c);
    const runtime = await admitDeletion(server, c.req.param("deployment")!, body.key);
    await runtime.requestDeletion(body.key);
    return c.body(null, 204);
  });

  // The device's session of a team's coder without an address or login claims them: the join screen, and Join
  // (docs/coder-identity.md §5). No session needed: the coder can't code before.
  app.post("/claim/check", rateLimit(server.rateLimiter, "claim"), async (c) => {
    const { request, login } = await deviceClaim(server, c);
    return c.json(await checkJoin(server.db, request, login));
  });
  app.post("/claim", rateLimit(server.rateLimiter, "claim"), async (c) => {
    const { request, login } = await deviceClaim(server, c);
    return c.json(await server.db.transaction((tx) => join(tx, request, login)));
  });

  // This device's session here, for the coder home: never starts one (docs/api/coder.md).
  app.get("/summary", async (c) => {
    requireClientHeader(c);
    const deploymentId = c.req.param("deployment")!;
    const device = readDevice(c);
    if (!device || isPreviewId(deploymentId)) throw nothingHere();
    const runtime = await server.deployments.admit(deploymentId, await proofOf(server, c));
    const key = await coderKey(device, deploymentId, participantFromUrl(runtime, urlParamsOf(c)));
    const [study] = await coderStudies(
      server.db,
      and(
        eq(coderSessions.studyId, runtime.studyId),
        eq(
          coderSessions.id,
          server.db
            .select({ id: sessionDevices.sessionId })
            .from(sessionDevices)
            .where(eq(sessionDevices.keyHash, key)),
        ),
      ),
    );
    if (!study) throw nothingHere();
    return c.json(study);
  });

  // Live updates while the coding screen is open (coderStream.ts): never starts a session
  const events = new Hono<CoderEnv>();
  events.get("/events", async (c) => {
    if (isPreviewId(c.req.param("deployment")!)) throw nothingHere();
    await admitCoder(server, c, { start: false });
    return coderStream(server, c);
  });
  app.route("/", events);

  const session = new Hono<CoderEnv>();
  session.use("*", async (c, next) => {
    const newSession = await admitCoder(server, c);
    await next();
    // Answers, a new or ended session: the study's pages update (throttled, shared/studyEvents.ts)
    const changed = newSession || c.req.method !== "GET";
    if (changed && c.res.ok && !isPreviewId(c.req.param("deployment")!))
      server.studyEvents.coderActivity(c.get("runtime").studyId);
  });

  // The continue link and devices of a coder who joined by the link (docs/coder-identity.md §4)
  session.get("/continue", async (c) => c.json(await c.get("runtime").continueLink(c.get("coder"))));
  session.post("/continue/new", async (c) => c.json(await c.get("runtime").newContinueLink(c.get("coder"))));
  session.get("/devices", async (c) =>
    c.json({ devices: await c.get("runtime").devices(c.get("coder"), c.get("deviceId")) }),
  );
  session.delete("/devices/:deviceId", async (c) => {
    await c.get("runtime").removeDevice(c.get("coder"), idParam(c, "deviceId"), c.get("deviceId"));
    return c.body(null, 204);
  });

  session.get("/session", async (c) => {
    const coder = c.get("coder");
    const joinedBy = isPreviewId(c.req.param("deployment")!) ? {} : { joinedBy: coder.joinedBy };
    return c.json({ ...(await c.get("runtime").session(coder)), signIn: c.get("signIn"), ...joinedBy });
  });

  session.get("/loop/:loop/next", async (c) => {
    const query = NextUnitQuerySchema.safeParse({ count: c.req.query("count") });
    if (!query.success) return c.json({ error: "Invalid count" }, 400);
    const coder = c.get("coder");
    const units = await c.get("runtime").nextUnits(coder, c.req.param("loop"), query.data.count);
    // The coder's groups, given at their first unit block
    const groups = coderGroups(coder.session);
    return c.json({ units, ...(Object.keys(groups).length > 0 ? { groups } : {}) });
  });

  session.get("/loop/:loop/units/:unitId", async (c) =>
    c.json(await c.get("runtime").loopUnit(c.get("coder"), c.req.param("loop"), idParam(c, "unitId"))),
  );

  session.post("/variables/unit", async (c) => {
    const body = await parseJson(c, PostUnitVariablesSchema);
    return c.json(
      await c
        .get("runtime")
        .submitUnit(c.get("coder"), body.unitId, body.variables, body.loop, c.get("deviceId"), body.timings, body.stop),
    );
  });

  session.post("/experiment/:name", async (c) =>
    c.json({ value: await c.get("runtime").assignCondition(c.get("coder"), c.req.param("name")) }),
  );

  session.post("/end", async (c) => {
    const body = await parseJson(c, EndSessionSchema);
    return c.json(await c.get("runtime").endSession(c.get("coder"), body.item, body.unit));
  });

  session.post("/reopen", async (c) => {
    await c.get("runtime").reopenSession(c.get("coder"));
    return c.body(null, 204);
  });

  session.post("/display", async (c) => {
    const body = await parseJson(c, DisplayEntrySchema);
    await c.get("runtime").recordDisplay(c.get("coder"), body);
    return c.body(null, 204);
  });

  session.post("/quit", async (c) => {
    return c.json({ deletionKey: await c.get("runtime").quitSession(c.get("coder")) });
  });

  session.post("/variables/coder", async (c) => {
    const body = await parseJson(c, PostCoderVariablesSchema);
    await c.get("runtime").submitCoderVariables(c.get("coder"), body.variables, c.get("deviceId"), body.timings);
    return c.body(null, 204);
  });

  app.route("/", session);
  return app;
}
