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
    verifiedHost: "claude.ai",
    redirectHost: "claude.ai",
  },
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
    const client = { getOAuthRequest: async () => REQUEST, approveOAuthRequest } as unknown as ResearcherApi;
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

  it("leaves deploying unticked until the researcher chooses it", async () => {
    const approveOAuthRequest = vi.fn<(id: string, body: OAuthApprove) => Promise<OAuthRedirect>>(async () => ({
      redirectTo: "https://claude.ai/cb?code=x",
    }));
    const asked = { ...REQUEST, scopes: ["studies:read", "studies:deploy"] } as OAuthRequestInfo;
    const client = { getOAuthRequest: async () => asked, approveOAuthRequest } as unknown as ResearcherApi;
    renderPage(client);
    const boxes = (await screen.findAllByRole("checkbox")) as HTMLInputElement[];
    expect(boxes.map((b) => b.checked)).toEqual([true, false]);
    fireEvent.click(boxes[1]!);
    fireEvent.click(screen.getByText("Allow"));
    await waitFor(() =>
      expect(approveOAuthRequest).toHaveBeenCalledWith("r1", {
        scopes: ["studies:read", "studies:deploy"],
        lifetimeDays: 30,
      }),
    );
  });

  it("shows who vouches for the assistant, never what it says about itself, and where the browser returns", async () => {
    const registered: OAuthRequestInfo = {
      ...REQUEST,
      client: { clientId: "atclient_x", name: "Claude", verifiedHost: null, redirectHost: "evil.example" },
    };
    renderPage({ getOAuthRequest: async () => registered } as unknown as ResearcherApi);
    expect(await screen.findByText("unverified (registered by itself)")).toBeTruthy();
    expect(screen.getByText("evil.example")).toBeTruthy();
    cleanup();
    renderPage({ getOAuthRequest: async () => REQUEST } as unknown as ResearcherApi);
    expect((await screen.findByText("Published by")).nextElementSibling?.textContent).toBe("claude.ai");
  });

  it("without a request, says to start from the assistant", async () => {
    renderPage({} as ResearcherApi, "");
    expect(await screen.findByText(/start from the assistant/)).toBeTruthy();
  });
});
