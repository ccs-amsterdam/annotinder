import { afterEach, describe, expect, it, vi } from "vitest";
import { CoderApiError, HttpCoderApi, requestDeletion, type HttpCoderApiConfig } from "./httpCoderApi";

afterEach(() => vi.unstubAllGlobals());

interface Request {
  url: string;
  method: string;
  body?: string;
  headers: Record<string, string>;
  credentials?: string;
}

/** A server answering every request with `respond` (default: a session of version 3); the requests it got. */
function server(respond: () => Response = () => Response.json({ version: 3 })): Request[] {
  const requests: Request[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    requests.push({
      url,
      method: init.method ?? "GET",
      body: typeof init.body === "string" ? init.body : undefined,
      headers: init.headers as Record<string, string>,
      credentials: init.credentials,
    });
    return respond();
  });
  return requests;
}

const api = (config: Partial<HttpCoderApiConfig> = {}) => new HttpCoderApi({ baseUrl: "/d/abc", ...config });

/** The error a request fails with. */
async function failure(run: Promise<unknown>): Promise<CoderApiError> {
  const err = await run.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(CoderApiError);
  return err as CoderApiError;
}

describe("the headers of a coder API request", () => {
  it("always: the marker cross-site forms can't send, as JSON, with the device's cookie", async () => {
    const requests = server();
    await api().getSession();
    expect(requests[0].url).toBe("/d/abc/session");
    expect(requests[0].headers).toEqual({ "content-type": "application/json", "x-annotinder": "1" });
    expect(requests[0].credentials).toBe("same-origin");
  });

  it("the link's secret, and signing in with another account until a request succeeded", async () => {
    const requests = server();
    const coder = api({ linkSecret: "s3cret", useLogin: true });
    await coder.getSession();
    expect(requests[0].headers).toMatchObject({ "x-link-secret": "s3cret", "x-use-login": "1" });
    await coder.getSession();
    expect(requests[1].headers).not.toHaveProperty("x-use-login");
  });

  it("the page's URL parameters as one query string, cut off at 2000 characters", async () => {
    const requests = server();
    await api({ urlParams: { pid: "p 7", source: "panel&co" } }).getSession();
    expect(requests[0].headers["x-url-params"]).toBe("pid=p+7&source=panel%26co");
    await api({ urlParams: { pid: "x".repeat(5000) } }).getSession();
    expect(requests[1].headers["x-url-params"]).toHaveLength(2000);
  });

  it("the loaded session's version, from the request after it was loaded", async () => {
    const requests = server();
    const coder = api();
    await coder.getSession();
    await coder.getNextUnits("loop_1", 5).catch(() => {});
    expect(requests[0].headers).not.toHaveProperty("x-annotinder-version");
    expect(requests[1].headers["x-annotinder-version"]).toBe("3");
    expect(requests[1].url).toBe("/d/abc/loop/loop_1/next?count=5");
  });

  it("a new session is asked for until a request succeeded, so only one is made", async () => {
    let ok = false;
    const requests = server(() => (ok ? Response.json({ version: 1 }) : new Response("down", { status: 503 })));
    const coder = api({ newSession: true });
    await coder.getSession().catch(() => {});
    ok = true;
    await coder.getSession();
    await coder.getSession();
    expect(requests.map((r) => r.headers["x-new-session"])).toEqual(["1", "1", undefined]);
  });

  it("a researcher coding anyway until a request succeeded, so the session starts once", async () => {
    let ok = false;
    const requests = server(() => (ok ? Response.json({ version: 1 }) : new Response("down", { status: 503 })));
    const coder = api({ researcherCodes: true });
    await coder.getSession().catch(() => {});
    ok = true;
    await coder.getSession();
    await coder.getSession();
    expect(requests.map((r) => r.headers["x-researcher-codes"])).toEqual(["1", "1", undefined]);
  });

  it("a signed-in person starting anonymously until a request succeeded, so the session starts once", async () => {
    let ok = false;
    const requests = server(() => (ok ? Response.json({ version: 1 }) : new Response("down", { status: 503 })));
    const coder = api({ anonymousStart: true });
    await coder.getSession().catch(() => {});
    ok = true;
    await coder.getSession();
    await coder.getSession();
    expect(requests.map((r) => r.headers["x-anonymous-start"])).toEqual(["1", "1", undefined]);
  });

  it("a loop's key and a unit's id are part of the path, encoded", async () => {
    const requests = server();
    await api().getLoopUnit("my loop/1", 42);
    expect(requests[0].url).toBe("/d/abc/loop/my%20loop%2F1/units/42");
  });
});

describe("a failed coder API request", () => {
  it("is the server's message, with its status and its code", async () => {
    server(() => Response.json({ error: "The design changed", code: "design_changed" }, { status: 409 }));
    const err = await failure(api().getSession());
    expect(err.message).toBe("The design changed");
    expect(err.status).toBe(409);
    expect(err.code).toBe("design_changed");
  });

  it("names the study a researcher's notice offers the preview of", async () => {
    server(() => Response.json({ error: "A researcher", code: "researcher_link", studyId: 12 }, { status: 409 }));
    const err = await failure(api().getSession());
    expect(err).toMatchObject({ code: "researcher_link", studyId: 12 });
  });

  it("names the address a signed-in person is told they start anonymously with", async () => {
    const body = { error: "Signed in", code: "anonymous_start", email: "ada@example.org" };
    server(() => Response.json(body, { status: 409 }));
    const err = await failure(api().getSession());
    expect(err).toMatchObject({ code: "anonymous_start", email: "ada@example.org" });
  });

  it("has no code when the server gives none, or one that is no text", async () => {
    server(() => Response.json({ error: "Not found", code: 7 }, { status: 404 }));
    const err = await failure(api().getSession());
    expect(err.message).toBe("Not found");
    expect(err.code).toBeUndefined();
  });

  it("is the whole body when it is JSON without an error text", async () => {
    server(() => new Response('{"detail":"x"}', { status: 400 }));
    expect((await failure(api().getSession())).message).toBe('{"detail":"x"}');
  });

  it("names the path and status when the answer is no JSON (a proxy's error page)", async () => {
    server(() => new Response("<h1>Bad gateway</h1>", { status: 502 }));
    const err = await failure(api().getSession());
    expect(err.message).toBe("Request to /session failed (502): <h1>Bad gateway</h1>");
    expect(err.status).toBe(502);
  });

  it("an answer without content (204) is no value, and no failure", async () => {
    server(() => new Response(null, { status: 204 }));
    expect(await api().reopenSession()).toBeUndefined();
  });
});

describe("requests that start no session", () => {
  it("redeeming a continue link fails with the server's code", async () => {
    server(() => Response.json({ error: "Unknown", code: "continue_invalid" }, { status: 404 }));
    const err = await failure(HttpCoderApi.redeemContinue({ baseUrl: "/d/abc" }, "token"));
    expect(err.code).toBe("continue_invalid");
  });
});

describe("the continue link and devices", () => {
  it("reads the link, makes a new one, lists the devices and removes one", async () => {
    const answers = [
      Response.json({ token: "abc" }),
      Response.json({ token: "def" }),
      Response.json({
        devices: [
          { id: 4, deviceType: "phone", browser: "Safari", os: "iOS", created: "2026-12-01T10:00:00Z", current: true },
        ],
      }),
      new Response(null, { status: 204 }),
    ];
    const requests = server(() => answers.shift()!);
    const coder = api();
    expect(await coder.getContinueLink()).toEqual({ token: "abc" });
    expect(await coder.newContinueLink()).toEqual({ token: "def" });
    expect((await coder.listDevices()).map((device) => device.id)).toEqual([4]);
    await coder.removeDevice(7);
    expect(requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      "GET /d/abc/continue",
      "POST /d/abc/continue/new",
      "GET /d/abc/devices",
      "DELETE /d/abc/devices/7",
    ]);
  });

  it("removing the current device fails with the server's code", async () => {
    server(() => Response.json({ error: "This device", code: "device_current" }, { status: 400 }));
    expect((await failure(api().removeDevice(4))).code).toBe("device_current");
  });
});

describe("stopping for good and asking for deletion", () => {
  it("quits without a body, and gets the session's deletion key", async () => {
    const requests = server(() => Response.json({ deletionKey: "key-0123456789abcdef" }));
    expect(await api().quitSession()).toEqual({ deletionKey: "key-0123456789abcdef" });
    expect(requests[0]).toMatchObject({ url: "/d/abc/quit", method: "POST", body: undefined });
  });

  it("asks for deletion with the key alone: no session, link or URL parameters", async () => {
    const requests = server(() => new Response(null, { status: 204 }));
    await requestDeletion("/d/abc", "key-0123456789abcdef");
    await api({ linkSecret: "s1" }).requestDeletion("key-0123456789abcdef");
    for (const request of requests) {
      expect(request).toMatchObject({ url: "/d/abc/deletion", method: "POST", credentials: "same-origin" });
      expect(JSON.parse(request.body!)).toEqual({ key: "key-0123456789abcdef" });
      expect(request.headers).toEqual({ "content-type": "application/json", "x-annotinder": "1" });
    }
  });

  it("an unknown deletion key fails with the server's code", async () => {
    server(() => Response.json({ error: "Unknown key", code: "deletion_key_invalid" }, { status: 404 }));
    const err = await failure(requestDeletion("/d/abc", "key-0123456789abcdef"));
    expect(err).toMatchObject({ status: 404, code: "deletion_key_invalid" });
  });
});

describe("the session's end", () => {
  it("gives until when the coder can go back as a date", async () => {
    server(() => Response.json({ reopen: { until: "2026-12-11T02:04:00.000Z" } }));
    const ended = await api().endSession();
    expect(ended.reopen?.until).toEqual(new Date("2026-12-11T02:04:00.000Z"));
  });
});
