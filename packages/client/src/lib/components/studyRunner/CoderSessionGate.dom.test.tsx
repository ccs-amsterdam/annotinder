// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StudyRunner } from "../StudyRunner";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

type Headers = Record<string, string>;

/**
 * A server whose `GET /session` is answered by `respond` (given the request's
 * headers); the headers of those requests. Anything else: 401 (no login).
 */
function server(respond: (headers: Headers) => Response): Headers[] {
  const sessions: Headers[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    if (!url.endsWith("/session")) return new Response(null, { status: 401 });
    sessions.push(init.headers as Headers);
    return respond(init.headers as Headers);
  });
  return sessions;
}

const refusal = (status: number, code: string, data: object = {}) =>
  Response.json({ error: code, code, ...data }, { status });

const run = () => render(<StudyRunner baseUrl="/api/d/abc123" linkSecret="secret" />);

describe("a signed-in person at a study without sign-in", () => {
  it("is told they take part anonymously, and starts by pressing Start", async () => {
    const sessions = server((headers) =>
      headers["x-anonymous-start"] === "1"
        ? refusal(503, "down")
        : refusal(409, "anonymous_start", { email: "ada@example.org" }),
    );
    run();
    expect(await screen.findByText("ada@example.org")).toBeTruthy();
    expect(screen.getByText(/in this study you take part anonymously/)).toBeTruthy();
    expect(screen.getByText(/The study is not linked to your account/)).toBeTruthy();
    // Nothing is started before Start
    expect(sessions).toHaveLength(1);
    expect(sessions[0]["x-anonymous-start"]).toBeUndefined();

    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await vi.waitFor(() => expect(sessions).toHaveLength(2));
    expect(sessions[1]).toMatchObject({ "x-anonymous-start": "1", "x-link-secret": "secret" });
  });

  it("who is a researcher of the study is asked that first, and then starts with both answers", async () => {
    const sessions = server((headers) => {
      if (headers["x-researcher-codes"] !== "1") return refusal(409, "researcher_link", { studyId: 12 });
      if (headers["x-anonymous-start"] !== "1") return refusal(409, "anonymous_start", { email: "ada@example.org" });
      return refusal(503, "down");
    });
    run();
    fireEvent.click(await screen.findByRole("button", { name: "Code anyway" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start" }));
    await vi.waitFor(() => expect(sessions).toHaveLength(3));
    expect(sessions[2]).toMatchObject({ "x-researcher-codes": "1", "x-anonymous-start": "1" });
  });
});

/** The session of a coder whose study is closed for them (`access`), with what else is given. */
const closedSession = (access: string, more: object = {}) =>
  Response.json({
    sessionId: 1,
    version: 1,
    codebook: { id: 1, title: "News study", items: [] },
    progress: [],
    variables: {},
    session: {},
    ended: null,
    access,
    ...more,
  });

describe("a coder the researchers blocked", () => {
  it("sees the message where the unit would be, in the coding screen with the User menu", async () => {
    server(() => closedSession("blocked", { blockMessage: "We have enough answers.\nThank you!" }));
    run();
    expect(await screen.findByText(/We have enough answers\./)).toBeTruthy();
    expect(screen.getByText("News study")).toBeTruthy();
    expect(screen.getByRole("button", { name: "User menu" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });


  it("sees one screen with the message the researchers wrote", async () => {
    server(() => Response.json({ error: "The study is full. Thank you.", code: "coder_blocked" }, { status: 403 }));
    run();
    expect(await screen.findByText("The study is full. Thank you.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
  });
});

describe("a study that is paused", () => {
  it("shows that in the coding screen, with Check again", async () => {
    server(() => closedSession("paused"));
    run();
    expect(await screen.findByText("This study is paused")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Check again" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "User menu" })).toBeTruthy();
  });
});
