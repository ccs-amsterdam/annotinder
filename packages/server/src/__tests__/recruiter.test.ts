import { describe, expect, it } from "vitest";
import { RecruiterPageSchema, RecruiterViewSchema, type RecruiterPage } from "@annotinder/contracts";
import { DEMO_PUBLIC_ID } from "../db/publicId.js";
import { adminHeaders, joinByLink, redeploy, restart, send, server, setJoin, useServer } from "./coderHarness.js";

// The recruiter page (contracts recruiter.ts): made, renewed and turned off
// by the researchers; read without sign-in by its secret, counts only.

const PAGE = "/api/study/1/recruiter";

function researcher(method: string, path = PAGE) {
  return server.request(path, { method, headers: adminHeaders });
}

async function makePage(): Promise<RecruiterPage> {
  const res = await researcher("POST");
  expect(res.status, await res.clone().text()).toBe(200);
  return RecruiterPageSchema.parse(await res.json());
}

/** The public endpoint, as the recruiter's browser asks it. */
function view(secret: string, publicId = DEMO_PUBLIC_ID) {
  return server.request(`/api/recruit/${publicId}`, { headers: { "x-recruiter-secret": secret } });
}

/** A participant starts a session on the study's link (and ends it at `end`, if given). */
async function participant(pid: string, end?: string) {
  const headers = { "x-link-secret": "demo-secret", "x-url-params": `PROLIFIC_PID=${pid}` };
  expect((await send(pid, "/session", {}, headers)).status).toBe(200);
  if (!end) return;
  const ended = await send(pid, "/end", { method: "POST", body: JSON.stringify({ item: end }) }, headers);
  expect(ended.status).toBe(200);
}

async function history(): Promise<string[]> {
  const res = await researcher("GET", "/api/study/1/history");
  return ((await res.json()) as { changes: { what: string }[] }).changes.map((c) => c.what);
}

describe("the recruiter page, for the researchers", () => {
  it("is made once, with an unguessable secret; renewing changes it; turning it off removes it", async () => {
    expect(await (await researcher("GET")).json()).toBeNull();
    const page = await makePage();
    expect(page.secret).toMatch(/^[0-9a-f]{32}$/);
    expect((await makePage()).secret).toBe(page.secret);
    expect(await (await researcher("GET")).json()).toMatchObject({ secret: page.secret });

    const renewed = await researcher("POST", `${PAGE}/secret`);
    const { secret } = RecruiterPageSchema.parse(await renewed.json());
    expect(secret).not.toBe(page.secret);
    expect((await view(page.secret)).status).toBe(404);
    expect((await view(secret)).status).toBe(200);

    expect((await researcher("DELETE")).status).toBe(204);
    expect(await (await researcher("GET")).json()).toBeNull();
    expect((await view(secret)).status).toBe(404);
    expect((await researcher("POST", `${PAGE}/secret`)).status).toBe(404);
    expect(await history()).toEqual(
      expect.arrayContaining(["recruiter_page_made", "recruiter_page_renewed", "recruiter_page_off"]),
    );
  });

  it("is only for a study whose coders join by the link, in the draft or as deployed", async () => {
    await setJoin({ signIn: true }, { deployed: true });
    const res = await researcher("POST");
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ code: "no_link_join" });
    // The draft is enough: the page can be made before the deploy
    await setJoin({ signIn: false });
    expect((await researcher("POST")).status).toBe(200);
  });

  it("needs the role that manages the link", async () => {
    const res = await server.request(PAGE, { method: "POST", headers: { ...adminHeaders, "x-dev-role": "READ" } });
    expect(res.status).toBe(403);
  });
});

describe("the recruiter page, for the recruiter", () => {
  it("shows the title, the link and its parameters, the endings and the counts; nothing about the coders", async () => {
    await server.request("/api/study/1", {
      method: "PUT",
      headers: adminHeaders,
      body: JSON.stringify({ name: "Demo study", redirectUrls: { done: "https://panel.example/done?cc=OK" } }),
    });
    await redeploy({}, [
      {
        ...joinByLink(undefined, { participantParam: { param: "PROLIFIC_PID" } }),
        urlParams: [{ name: "wave", values: [{ value: "1" }, { value: "2" }], default: "1" }],
        end: { redirectSetting: "done" },
        public: { title: "News and you" },
      },
      { type: "end", name: "too_young", outcome: "screenout", redirectUrl: "https://panel.example/out" },
    ]);
    await participant("P-started");
    await participant("P-screened", "too_young");
    await participant("P-done", "_end");
    const { secret } = await makePage();

    const res = await view(secret);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    const page = RecruiterViewSchema.parse(JSON.parse(text));
    expect(page).toMatchObject({
      title: "News and you",
      live: true,
      links: [{ secret: "demo-secret", open: true }],
      params: [
        { key: "PROLIFIC_PID", name: "participant id", participantId: true, required: true },
        { key: "wave", name: "wave", participantId: false, required: false, values: ["1", "2"], default: "1" },
      ],
      endings: [
        { outcome: "complete", redirectUrl: "https://panel.example/done?cc=OK" },
        { outcome: "screenout", redirectUrl: "https://panel.example/out" },
      ],
      total: { started: 3, complete: 1, screenout: 1, quit: 0 },
    });
    expect(page.days).toHaveLength(14);
    expect(page.days.at(-1)).toEqual({
      day: new Date().toISOString().slice(0, 10),
      started: 3,
      complete: 1,
      screenout: 1,
      quit: 0,
    });
    // No participant ids, coder ids or the study's own name
    const sessions = (await (await researcher("GET", "/api/study/1/sessions")).json()) as {
      sessions: { coder: string }[];
    };
    expect(sessions.sessions).toHaveLength(3);
    for (const hidden of ["P-started", "P-screened", "P-done", "Demo study", ...sessions.sessions.map((s) => s.coder)])
      expect(text).not.toContain(hidden);
  });

  it("is not found with a wrong secret, another study's id, no secret, or once coders don't join by the link", async () => {
    const { secret } = await makePage();
    const oneOff = `${secret.slice(0, -1)}${secret.endsWith("0") ? "1" : "0"}`;
    expect((await view(oneOff)).status).toBe(404);
    expect((await view(secret, "zzzzzzzzzzzz")).status).toBe(404);
    expect((await view("")).status).toBe(404);
    expect(await (await view("nope")).json()).toMatchObject({ code: "not_found" });
    await setJoin({ signIn: true }, { deployed: true });
    expect((await view(secret)).status).toBe(404);
  });

  it("is rate limited per address", async () => {
    const { secret } = await makePage();
    useServer(restart({}, { rateLimits: { recruiter: 2 } }));
    expect((await view(secret)).status).toBe(200);
    expect((await view("guess")).status).toBe(404);
    expect((await view(secret)).status).toBe(429);
  });
});
