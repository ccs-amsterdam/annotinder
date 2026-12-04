// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { OAuthApprove, OAuthRedirect, OAuthRequestInfo } from "@annotinder/contracts";
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from "@tanstack/react-router";
import type { ResearcherApi } from "../lib/api/httpResearcherApi";
import { ConnectPage } from "./ConnectPage";

const REQUEST: OAuthRequestInfo = {
  client: {
    clientId: "https://claude.ai/oauth/client.json",
    name: "Claude",
    known: null,
    verifiedHost: "claude.ai",
    redirectHost: "claude.ai",
    loopback: false,
  },
  audience: "mcp",
  scopes: ["studies:read"],
  expires: new Date(Date.now() + 600_000),
};

let assign: ReturnType<typeof vi.fn<(url: string | URL) => void>>;
beforeEach(() => {
  assign = vi.fn();
  vi.spyOn(window.location, "assign").mockImplementation(assign);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const STUDIES = [
  { id: 7, name: "Pilot" },
  { id: 8, name: "Main" },
];

/** A client with this authorization request and the researcher's studies, logged in with a second factor just now (`fresh`). */
const clientFor = (
  info: OAuthRequestInfo,
  approveOAuthRequest?: ResearcherApi["approveOAuthRequest"],
  { fresh = true } = {},
) =>
  ({
    getOAuthRequest: async () => info,
    listStudies: async () => STUDIES,
    getMe: async () => ({ twoFactor: { freshUntil: fresh ? new Date(Date.now() + 600_000) : null } }),
    loginUrl: (returnTo: string, options: { stepUp?: boolean }) =>
      `/login?returnTo=${returnTo}&stepUp=${options.stepUp}`,
    approveOAuthRequest,
  }) as unknown as ResearcherApi;

/** The page in a router (it links to the About page). */
function renderPage(client: ResearcherApi, requestId = "r1") {
  const rootRoute = createRootRoute({ component: () => <ConnectPage client={client} requestId={requestId} /> });
  const router = createRouter({ routeTree: rootRoute, history: createMemoryHistory() });
  return render(<RouterProvider router={router} />);
}

describe("the consent page", () => {
  it("offers what the assistant asked for, and sends the browser back with the researcher's choice", async () => {
    const approveOAuthRequest = vi.fn<(id: string, body: OAuthApprove) => Promise<OAuthRedirect>>(async () => ({
      redirectTo: "https://claude.ai/cb?code=x",
    }));
    const client = clientFor(REQUEST, approveOAuthRequest);
    renderPage(client);
    expect(await screen.findByText("Read studies")).toBeTruthy();
    // Writing wasn't asked for: not offered
    expect(screen.queryByText("Edit studies")).toBeNull();
    expect(screen.getByText(/goes to its AI provider/)).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "90" } });
    fireEvent.click(screen.getByText("Allow"));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://claude.ai/cb?code=x"));
    expect(approveOAuthRequest).toHaveBeenCalledWith("r1", { scopes: ["studies:read"], lifetimeDays: 90 });
  });

  it("ticks all it asked for but creating studies, which the researcher chooses", async () => {
    const approveOAuthRequest = vi.fn<(id: string, body: OAuthApprove) => Promise<OAuthRedirect>>(async () => ({
      redirectTo: "https://claude.ai/cb?code=x",
    }));
    const asked = {
      ...REQUEST,
      scopes: ["studies:read", "studies:create", "studies:deploy", "units:read", "results:read"],
    } as OAuthRequestInfo;
    const client = clientFor(asked, approveOAuthRequest);
    renderPage(client);
    const boxes = (await screen.findAllByRole("checkbox")).slice(0, 5) as HTMLInputElement[];
    expect(boxes.map((b) => b.checked)).toEqual([true, false, true, true, true]);
    expect(
      screen.getByText("What the assistant can do in a study is also limited by that study's AI settings."),
    ).toBeTruthy();
    fireEvent.click(boxes[1]!);
    fireEvent.click(screen.getByText("Allow"));
    await waitFor(() =>
      expect(approveOAuthRequest).toHaveBeenCalledWith("r1", {
        scopes: ["studies:read", "studies:create", "studies:deploy", "units:read", "results:read"],
        lifetimeDays: 30,
      }),
    );
  });

  it("offers a choice of studies", async () => {
    const approveOAuthRequest = vi.fn<(id: string, body: OAuthApprove) => Promise<OAuthRedirect>>(async () => ({
      redirectTo: "https://claude.ai/cb?code=x",
    }));
    const asked = { ...REQUEST, scopes: ["studies:read", "results:read"] } as OAuthRequestInfo;
    renderPage(clientFor(asked, approveOAuthRequest));
    const data = (await screen.findByText("Read answers")).closest("label")!.querySelector("input")!;
    expect(data.checked).toBe(true);
    fireEvent.click(screen.getByLabelText(/only these studies/));
    // None chosen yet: nothing to allow
    expect((screen.getByText("Allow").closest("button") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(await screen.findByLabelText("Pilot"));
    fireEvent.click(screen.getByText("Allow"));
    await waitFor(() =>
      expect(approveOAuthRequest).toHaveBeenCalledWith("r1", {
        scopes: ["studies:read", "results:read"],
        studies: [7],
        lifetimeDays: 30,
      }),
    );
  });

  it("shows who vouches for the assistant, never what it says about itself, and where the browser returns", async () => {
    const registered: OAuthRequestInfo = {
      ...REQUEST,
      client: {
        clientId: "atclient_x",
        name: "Claude",
        known: null,
        verifiedHost: null,
        redirectHost: "evil.example",
        loopback: false,
      },
    };
    renderPage(clientFor(registered));
    expect(await screen.findByText("unverified (registered by itself)")).toBeTruthy();
    expect(screen.getByText("evil.example")).toBeTruthy();
    cleanup();
    renderPage(clientFor(REQUEST));
    expect((await screen.findByText("Published by")).nextElementSibling?.textContent).toBe("claude.ai");
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("shows a known client by its name and logo, with its notice, and no publisher", async () => {
    const notice = "AnnoTinder R is a public client that anyone can use. Only continue if you started it yourself.";
    const known: OAuthRequestInfo = {
      ...REQUEST,
      audience: "api",
      client: {
        clientId: "annotinder-r",
        name: "AnnoTinder R",
        known: { name: "AnnoTinder R", icon: "r", notice, url: null },
        verifiedHost: null,
        redirectHost: "127.0.0.1:53682",
        loopback: true,
      },
    };
    renderPage(clientFor(known));
    expect((await screen.findByRole("note")).textContent).toBe(notice);
    expect(screen.getByRole("img", { name: "R" })).toBeTruthy();
    expect(screen.getByText("Application").nextElementSibling?.textContent).toMatch(/AnnoTinder R$/);
    expect(screen.queryByText("Published by")).toBeNull();
    expect(screen.queryByText(/registered by itself/)).toBeNull();
  });

  it("warns about an application on this computer that registered itself", async () => {
    const local: OAuthRequestInfo = {
      ...REQUEST,
      client: { ...REQUEST.client, verifiedHost: null, redirectHost: "127.0.0.1:8000", loopback: true },
    };
    renderPage(clientFor(local));
    expect((await screen.findByRole("note")).textContent).toMatch(/runs on your own computer/);
    expect(screen.getByText("unverified (registered by itself)")).toBeTruthy();
  });

  it("without a request, says to start from the application", async () => {
    renderPage({} as ResearcherApi, "");
    expect(await screen.findByText(/start from the application/)).toBeTruthy();
  });

  it("asks to confirm it's you first, without a recent login with a second factor", async () => {
    renderPage(clientFor(REQUEST, undefined, { fresh: false }));
    fireEvent.click(await screen.findByText("Confirm it's you"));
    expect(assign).toHaveBeenCalledWith(expect.stringMatching(/^\/login\?returnTo=.*&stepUp=true$/));
    expect((screen.getByText("Allow").closest("button") as HTMLButtonElement).disabled).toBe(true);
  });

  it("says when the application gets an API key, without the AI policy's notes", async () => {
    const asked = { ...REQUEST, audience: "api", scopes: ["studies:read", "results:read"] } as OAuthRequestInfo;
    renderPage(clientFor(asked));
    expect(await screen.findByText("Connect an application")).toBeTruthy();
    expect(screen.getByText(/wants to work in your studies, with an API key/)).toBeTruthy();
    expect(screen.queryByText(/AI settings/)).toBeNull();
    expect(screen.queryByText(/AI provider/)).toBeNull();
    expect(screen.queryByText(/Coders' personal data/)).toBeNull();
    expect(screen.getByText(/It never sees your coders' names/)).toBeTruthy();
  });

  it("offers coders' personal data, unticked, only to an application that asked for it", async () => {
    const approveOAuthRequest = vi.fn<(id: string, body: OAuthApprove) => Promise<OAuthRedirect>>(async () => ({
      redirectTo: "https://r.example/cb?code=x",
    }));
    const asked = {
      ...REQUEST,
      audience: "api",
      scopes: ["studies:read", "results:read", "coders:details"],
    } as OAuthRequestInfo;
    renderPage(clientFor(asked, approveOAuthRequest));
    const label = await screen.findByText("Coders' personal data: names, email addresses, participant ids");
    const box = label.closest("label")!.querySelector("input")!;
    expect(box.checked).toBe(false);
    expect(screen.getByText(/only if the application needs it/)).toBeTruthy();
    // It comes only with Read answers: ticking it ticks that again
    const answers = screen.getByText("Read answers").closest("label")!.querySelector("input")!;
    fireEvent.click(answers);
    fireEvent.click(box);
    expect(answers.checked).toBe(true);
    fireEvent.click(screen.getByText("Allow"));
    await waitFor(() =>
      expect(approveOAuthRequest).toHaveBeenCalledWith("r1", {
        scopes: ["studies:read", "results:read", "coders:details"],
        lifetimeDays: 30,
      }),
    );
  });

  it("never offers coders' personal data to an AI assistant", async () => {
    const asked = { ...REQUEST, scopes: ["studies:read", "results:read", "coders:details"] } as OAuthRequestInfo;
    renderPage(clientFor(asked));
    expect(await screen.findByText("Read answers")).toBeTruthy();
    expect(screen.queryByText(/Coders' personal data/)).toBeNull();
  });
});
