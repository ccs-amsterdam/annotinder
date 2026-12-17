// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { CodeHomePage } from "./CodeHomePage";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const study = (deployment: string, kind: "team" | "crowd", title: string) => ({
  deployment,
  kind,
  title,
  started: null,
  lastActive: null,
  ended: null,
  units: 0,
});
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

const overview = {
  studies: [
    {
      deployment: "team00000001",
      title: "Expert coding",
      joinedAt: "2026-01-01T00:00:00Z",
      leftAt: null,
      deletion: null,
      researchers: [{ userId: 4, name: "Rita", email: "rita@uni.nl", contact: true }],
    },
  ],
  connections: [{ userId: 4, name: "Rita", email: "rita@uni.nl", studies: 1, researcher: true, tags: [] }],
  detailsShown: "shared",
};

/** The server: the login's team studies and overview, the crowd study's summary; requests in `calls`. */
function serve(calls: [string, RequestInit | undefined][] = []) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push([url, init]);
      if (url.endsWith("/coder/sessions")) return json([study("team00000001", "team", "Expert coding")]);
      if (url.endsWith("/coder/team")) return json(overview);
      if (url.endsWith("/coder/team/settings")) return json({ detailsShown: "always" });
      if (url.includes("/coder/team/")) return new Response(null, { status: 204 });
      return json(study("crowd0000001", "crowd", "Panel survey"));
    }),
  );
}

describe("the coder's home", () => {
  it("lists a team's studies of the login apart from the crowd studies of this device", async () => {
    localStorage.setItem("annotinder:studies", JSON.stringify([{ deployment: "crowd0000001", params: {} }]));
    serve();
    render(<CodeHomePage apiUrl="/api" />);
    const team = await screen.findByRole("region", { name: "Your team studies" });
    expect(within(team).getByText("Expert coding")).toBeTruthy();
    expect(await within(team).findByText("With Rita (contact person)")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Crowd studies" }));
    const here = screen.getByRole("region", { name: "Studies you took part in anonymously on this device" });
    expect(within(here).getByText("Panel survey")).toBeTruthy();
  });

  it("leaves a team's study, asking for the data to be deleted", async () => {
    const calls: [string, RequestInit | undefined][] = [];
    serve(calls);
    render(<CodeHomePage apiUrl="/api" />);
    fireEvent.click(await screen.findByRole("button", { name: "Leave and ask to delete my data" }));
    fireEvent.click(screen.getByRole("button", { name: "Leave and ask to delete" }));
    await waitFor(() => expect(calls.some(([url]) => url === "/api/coder/team/team00000001/leave")).toBe(true));
    const [, init] = calls.find(([url]) => url.endsWith("/leave"))!;
    expect(JSON.parse(String(init?.body))).toEqual({ deleteData: true });
  });

  it("sets who may see the coder's details, and lists the researchers they know", async () => {
    const calls: [string, RequestInit | undefined][] = [];
    serve(calls);
    render(<CodeHomePage apiUrl="/api" />);
    fireEvent.click(await screen.findByRole("tab", { name: "Team settings" }));
    fireEvent.click(screen.getByRole("button", { name: "1 team study together" }));
    expect(screen.getAllByText("Expert coding").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByLabelText("always"));
    await waitFor(() => expect(calls.some(([url]) => url === "/api/coder/team/settings")).toBe(true));
    const [, init] = calls.find(([url]) => url.endsWith("/settings"))!;
    expect(JSON.parse(String(init?.body))).toEqual({ detailsShown: "always" });
  });
});
