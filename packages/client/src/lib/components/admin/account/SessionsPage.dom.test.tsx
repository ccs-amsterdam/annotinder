// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AccountActivity, LoginSession, MeResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { SessionsPage } from "./SessionsPage";

// Sessions and API keys: the browsers the user is logged in on, to end one
// or all others (never this one), and their API keys.

afterEach(cleanup);

const ACCOUNT_URL = "https://auth.example.org/realms/lab/account";

const me = (used = true): MeResponse => ({
  email: "jane@uni.nl",
  name: "Jane Doe",
  accountUrl: ACCOUNT_URL,
  role: "researcher",
  limits: {},
  usage: { studies: 0, units: 0 },
  researcherRequest: null,
  canRequestResearcher: true,
  twoFactor: { enabled: true, used, adminOff: false },
  stepUp: { until: null, pin: { set: false, locked: false, declined: false } },
  linkNeeded: false,
});

const session = (id: number, changes: Partial<LoginSession> = {}): LoginSession => ({
  id,
  device: "Firefox on Linux",
  created: new Date(),
  lastActive: new Date(),
  current: false,
  mfa: false,
  address: null,
  ...changes,
});

const ACTIVITY: AccountActivity[] = [
  { id: 3, at: new Date(), event: "study_exported", address: "145.1.2.3", device: null, details: { study: "Pilot X" } },
  { id: 2, at: new Date(), event: "api_key_created", address: "145.1.2.3", device: null, details: { key: "laptop R" } },
  {
    id: 1,
    at: new Date(),
    event: "login",
    address: "145.1.2.3",
    device: "Firefox on Linux",
    details: { provider: "login.uni.nl", mfa: true },
  },
  { id: 0, at: new Date(), event: "something_new", address: null, device: null, details: {} },
];

function renderPage(sessions: LoginSession[], { used = true } = {}) {
  let live = sessions;
  const client = {
    listLoginSessions: vi.fn(async () => live),
    endLoginSession: vi.fn(async (id: number) => {
      live = live.filter((s) => s.id !== id);
    }),
    endOtherLoginSessions: vi.fn(async () => {
      const ended = live.filter((s) => !s.current).length;
      live = live.filter((s) => s.current);
      return ended;
    }),
    listApiKeys: async () => [],
    listStudies: async () => [],
    listAccountActivity: vi.fn(async () => ({ events: ACTIVITY })),
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SessionsPage client={client as unknown as ResearcherApi} me={me(used)} onBack={() => {}} />
    </QueryClientProvider>,
  );
  return client;
}

const row = (text: string) => screen.getByText(text).closest("li")!;

describe("the sessions page", () => {
  it("lists the browsers, marks this one, and can't end it", async () => {
    renderPage([
      session(1, { current: true, mfa: true }),
      session(2, { device: "Safari on iPhone" }),
      session(3, { device: null }),
    ]);
    await screen.findByText("Safari on iPhone");
    const current = within(screen.getByText("This browser").closest("li")!);
    expect(current.getByText(/with second factor/)).toBeTruthy();
    expect(current.queryByRole("button", { name: "End" })).toBeNull();
    expect(within(row("Safari on iPhone")).getByRole("button", { name: "End" })).toBeTruthy();
    expect(within(row("Unknown browser")).queryByText(/with second factor/)).toBeNull();
    const provider = screen.getByRole("link", { name: /Account settings/ });
    expect(provider.getAttribute("href")).toBe(ACCOUNT_URL);
  });

  it("ends one session", async () => {
    const client = renderPage([session(1, { current: true }), session(2, { device: "Safari on iPhone" })]);
    fireEvent.click(within(await waitFor(() => row("Safari on iPhone"))).getByRole("button", { name: "End" }));
    await waitFor(() => expect(screen.queryByText("Safari on iPhone")).toBeNull());
    expect(client.endLoginSession).toHaveBeenCalledWith(2);
    expect(screen.queryByRole("button", { name: "End all other sessions" })).toBeNull();
  });

  it("ends all other sessions", async () => {
    const client = renderPage([session(1, { current: true }), session(2), session(3)]);
    fireEvent.click(await screen.findByRole("button", { name: "End all other sessions" }));
    const sessions = within(screen.getByRole("region", { name: "Browser sessions" }));
    await waitFor(() => expect(sessions.getAllByRole("listitem")).toHaveLength(1));
    expect(client.endOtherLoginSessions).toHaveBeenCalled();
    expect(screen.getByText("This browser")).toBeTruthy();
  });

  it("shows where each session logged in from", async () => {
    renderPage([session(1, { current: true, address: "145.1.2.3" })]);
    expect(await screen.findByText(/logged in .* from 145\.1\.2\.3/)).toBeTruthy();
  });

  it("lists the recent account activity in plain words", async () => {
    renderPage([session(1, { current: true })]);
    const activity = within(await screen.findByRole("region", { name: "Recent account activity" }));
    expect(await activity.findByText("Logged in · Firefox on Linux · with second factor · 145.1.2.3")).toBeTruthy();
    expect(activity.getByText("API key 'laptop R' made · 145.1.2.3")).toBeTruthy();
    expect(activity.getByText("Study 'Pilot X' exported · 145.1.2.3")).toBeTruthy();
    // An event this client doesn't know: by its name
    expect(activity.getByText("Something new")).toBeTruthy();
  });

  it("shows the API keys; making them needs a second factor", async () => {
    renderPage([session(1, { current: true })], { used: false });
    expect(await screen.findByText("No keys yet.")).toBeTruthy();
    expect(screen.getByText(/Creating and revoking keys needs a login with a second factor/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "New API key" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
