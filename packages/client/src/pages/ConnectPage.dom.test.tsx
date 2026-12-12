// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { OAuthApprove, OAuthRedirect, OAuthRequestInfo } from "@annotinder/contracts";
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from "@tanstack/react-router";
import type { ResearcherApi } from "../lib/api/httpResearcherApi";
import { ConnectPage } from "./ConnectPage";

/** The confirmation of a client that isn't a known one. */
function newClient(called: string, key = "an MCP key (for an AI assistant)", goesTo = '"claude.ai"') {
  return {
    message: `You are trying to connect to AnnoTinder using a new client, called ${called}. It asks for ${key}, which will be sent to ${goesTo}. You should only continue if you yourself initiated this.`,
    checkbox: "I started this connection myself",
  };
}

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
  confirmation: newClient('"Claude", published by claude.ai'),
  expires: new Date(Date.now() + 600_000),
};

const R_CONFIRMATION = {
  message:
    'You are about to connect R to your AnnoTinder account using the "annotinderr" R package. You should only continue if you yourself initiated this using the official "annotinderr" R package.',
  checkbox: 'I am using the "annotinderr" R package',
};

/** The R package asking for an API key. */
const R_REQUEST: OAuthRequestInfo = {
  ...REQUEST,
  audience: "api",
  client: {
    clientId: "annotinder-r",
    name: "AnnoTinder R",
    known: { name: "AnnoTinder R", icon: "r", url: null },
    verifiedHost: null,
    redirectHost: "127.0.0.1:53682",
    loopback: true,
  },
  confirmation: R_CONFIRMATION,
};

const continueButton = () => screen.getByText("Continue").closest("button") as HTMLButtonElement;

let assign: ReturnType<typeof vi.fn<(url: string | URL) => void>>;
beforeEach(() => {
  assign = vi.fn();
  vi.spyOn(window.location, "assign").mockImplementation(assign);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  sessionStorage.clear();
});

const STUDIES = [
  { id: 7, name: "Pilot" },
  { id: 8, name: "Main" },
];

/** A client with this authorization request and the researcher's studies, logged in just now (`fresh`); `pin`: they set one. */
const clientFor = (
  info: OAuthRequestInfo,
  approveOAuthRequest?: ResearcherApi["approveOAuthRequest"],
  { fresh = true, pin = false, confirmPin = vi.fn() } = {},
) =>
  ({
    getOAuthRequest: async () => info,
    listStudies: async () => STUDIES,
    getMe: async () => ({
      stepUp: {
        until: fresh ? new Date(Date.now() + 600_000) : null,
        pin: { set: pin, locked: false, declined: true },
      },
    }),
    confirmPin,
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

/** The page, with its confirmation ticked: the form. */
async function renderConfirmed(client: ResearcherApi) {
  renderPage(client);
  fireEvent.click(await screen.findByLabelText(/^I (started|am using)/));
  fireEvent.click(continueButton());
}

describe("the consent page", () => {
  it("offers what the assistant asked for, and sends the browser back with the researcher's choice", async () => {
    const approveOAuthRequest = vi.fn<(id: string, body: OAuthApprove) => Promise<OAuthRedirect>>(async () => ({
      redirectTo: "https://claude.ai/cb?code=x",
    }));
    await renderConfirmed(clientFor(REQUEST, approveOAuthRequest));
    expect(await screen.findByText("Read studies")).toBeTruthy();
    // Writing wasn't asked for: not offered
    expect(screen.queryByText("Edit studies")).toBeNull();
    expect(screen.getByText(/goes to its AI provider/)).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "90" } });
    fireEvent.click(screen.getByText("Allow"));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://claude.ai/cb?code=x"));
    expect(approveOAuthRequest).toHaveBeenCalledWith("r1", {
      scopes: ["studies:read"],
      lifetimeDays: 90,
      confirmed: true,
    });
  });

  it("ticks all it asked for but creating studies, which the researcher chooses", async () => {
    const approveOAuthRequest = vi.fn<(id: string, body: OAuthApprove) => Promise<OAuthRedirect>>(async () => ({
      redirectTo: "https://claude.ai/cb?code=x",
    }));
    const asked = {
      ...REQUEST,
      scopes: ["studies:read", "studies:create", "studies:deploy", "units:read", "results:read"],
    } as OAuthRequestInfo;
    await renderConfirmed(clientFor(asked, approveOAuthRequest));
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
        confirmed: true,
      }),
    );
  });

  it("offers a choice of studies", async () => {
    const approveOAuthRequest = vi.fn<(id: string, body: OAuthApprove) => Promise<OAuthRedirect>>(async () => ({
      redirectTo: "https://claude.ai/cb?code=x",
    }));
    const asked = { ...REQUEST, scopes: ["studies:read", "results:read"] } as OAuthRequestInfo;
    await renderConfirmed(clientFor(asked, approveOAuthRequest));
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
        confirmed: true,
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
    await renderConfirmed(clientFor(registered));
    expect(await screen.findByText("unverified (registered by itself)")).toBeTruthy();
    expect(screen.getByText("evil.example")).toBeTruthy();
    cleanup();
    sessionStorage.clear();
    await renderConfirmed(clientFor(REQUEST));
    expect((await screen.findByText("Published by")).nextElementSibling?.textContent).toBe("claude.ai");
  });

  it("asks an AI assistant to be confirmed first, by the name it states", async () => {
    renderPage(clientFor(REQUEST));
    expect(await screen.findByText(newClient('"Claude", published by claude.ai').message)).toBeTruthy();
    expect(screen.queryByText("Allow")).toBeNull();
    expect(continueButton().disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("I started this connection myself"));
    fireEvent.click(continueButton());
    expect(screen.getByText("Allow")).toBeTruthy();
  });

  it("asks the R package to be confirmed first, then shows the form, and sends the confirmation", async () => {
    const approveOAuthRequest = vi.fn<(id: string, body: OAuthApprove) => Promise<OAuthRedirect>>(async () => ({
      redirectTo: "http://127.0.0.1:53682/?code=x",
    }));
    renderPage(clientFor(R_REQUEST, approveOAuthRequest));
    expect(await screen.findByText(R_CONFIRMATION.message)).toBeTruthy();
    expect(screen.queryByText("Allow")).toBeNull();
    expect(continueButton().disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(R_CONFIRMATION.checkbox));
    expect(continueButton().disabled).toBe(false);
    fireEvent.click(continueButton());
    // The form: the known client by its name and logo, no publisher, the message not again
    expect(screen.getByRole("img", { name: "R" })).toBeTruthy();
    expect(screen.getByText("Application").nextElementSibling?.textContent).toMatch(/AnnoTinder R$/);
    expect(screen.queryByText("Published by")).toBeNull();
    expect(screen.queryByText(R_CONFIRMATION.message)).toBeNull();
    fireEvent.click(screen.getByText("Allow"));
    await waitFor(() =>
      expect(approveOAuthRequest).toHaveBeenCalledWith("r1", {
        scopes: ["studies:read"],
        lifetimeDays: 30,
        confirmed: true,
      }),
    );
  });

  it("keeps the confirmation when the page loads again (after a step-up login), for that request only", async () => {
    renderPage(clientFor(R_REQUEST, undefined, { fresh: false }));
    fireEvent.click(await screen.findByLabelText(R_CONFIRMATION.checkbox));
    fireEvent.click(continueButton());
    // Then the step-up, which leaves the page
    expect(screen.getByText("Confirm it's you")).toBeTruthy();
    cleanup();
    renderPage(clientFor(R_REQUEST));
    expect(await screen.findByText("Allow")).toBeTruthy();
    expect(screen.queryByText(R_CONFIRMATION.message)).toBeNull();
    cleanup();
    renderPage(clientFor(R_REQUEST), "r2");
    expect(await screen.findByText(R_CONFIRMATION.message)).toBeTruthy();
  });

  it("asks an application that registered itself for an API key to be confirmed, by the name it states", async () => {
    const local: OAuthRequestInfo = {
      ...REQUEST,
      audience: "api",
      client: {
        ...REQUEST.client,
        name: "My script",
        verifiedHost: null,
        redirectHost: "127.0.0.1:8000",
        loopback: true,
      },
      confirmation: newClient('"My script" (a name it gave itself; not verified)', "an API key", "your own computer"),
    };
    renderPage(clientFor(local));
    expect(
      await screen.findByText(
        newClient('"My script" (a name it gave itself; not verified)', "an API key", "your own computer").message,
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByLabelText("I started this connection myself"));
    fireEvent.click(continueButton());
    expect(screen.getByText("unverified (registered by itself)")).toBeTruthy();
  });

  it("without a request, says to start from the application", async () => {
    renderPage({} as ResearcherApi, "");
    expect(await screen.findByText(/start from the application/)).toBeTruthy();
  });

  it("asks to confirm it's you after the confirmation, without a recent login: by signing in again", async () => {
    await renderConfirmed(clientFor(REQUEST, undefined, { fresh: false }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirm it's you" }));
    fireEvent.click(await screen.findByRole("button", { name: "Sign in again" }));
    expect(assign).toHaveBeenCalledWith(expect.stringMatching(/^\/login\?returnTo=.*&stepUp=true$/));
    expect((screen.getByText("Allow").closest("button") as HTMLButtonElement).disabled).toBe(true);
  });

  it("or with the PIN, which allows it at once", async () => {
    const confirmPin = vi.fn(async () => ({ until: new Date(Date.now() + 600_000) }));
    await renderConfirmed(clientFor(REQUEST, undefined, { fresh: false, pin: true, confirmPin }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirm it's you" }));
    fireEvent.change(await screen.findByLabelText("PIN"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() =>
      expect((screen.getByText("Allow").closest("button") as HTMLButtonElement).disabled).toBe(false),
    );
    expect(confirmPin).toHaveBeenCalledWith("123456");
    expect(assign).not.toHaveBeenCalled();
  });

  it("says when the application gets an API key, without the AI policy's notes", async () => {
    const asked = { ...REQUEST, audience: "api", scopes: ["studies:read", "results:read"] } as OAuthRequestInfo;
    await renderConfirmed(clientFor(asked));
    expect(await screen.findByText("Connect an application")).toBeTruthy();
    expect(screen.getByText(/asks for an API key to work in your studies/)).toBeTruthy();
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
    await renderConfirmed(clientFor(asked, approveOAuthRequest));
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
        confirmed: true,
      }),
    );
  });

  it("never offers coders' personal data to an AI assistant", async () => {
    const asked = { ...REQUEST, scopes: ["studies:read", "results:read", "coders:details"] } as OAuthRequestInfo;
    await renderConfirmed(clientFor(asked));
    expect(await screen.findByText("Read answers")).toBeTruthy();
    expect(screen.queryByText(/Coders' personal data/)).toBeNull();
  });
});
