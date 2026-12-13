// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { MeResponse } from "@annotinder/contracts";
import { HttpResearcherApi, type ResearcherApi } from "../../../api/httpResearcherApi";
import { AccountMenu } from "./AccountMenu";
import { ResearcherGate } from "./ResearcherGate";

// Who is logged in, and their account settings at the login provider: the
// standard's "Account settings" link while someone is logged in, and where
// a login was refused for an unconfirmed email address.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const ACCOUNT_URL = "https://auth.example.org/realms/lab/account";

const me = (changes: Partial<MeResponse> = {}): MeResponse => ({
  email: "jane@uni.nl",
  name: "Jane Doe",
  accountUrl: ACCOUNT_URL,
  role: "researcher",
  limits: {},
  usage: { studies: 0, units: 0 },
  researcherRequest: null,
  canRequestResearcher: true,
  twoFactor: { enabled: true, used: true, adminOff: false },
  stepUp: { until: null },
  linkNeeded: false,
  ...changes,
});

function openMenu(props: { me: MeResponse | null; dev?: boolean; client?: ResearcherApi }) {
  render(<AccountMenu client={{} as ResearcherApi} {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Account and settings" }));
}

describe("the account menu", () => {
  it("shows the name with the email address, and links to the account settings", () => {
    openMenu({ me: me() });
    expect(screen.getAllByText("Jane Doe").length).toBeGreaterThan(0);
    expect(screen.getByText("jane@uni.nl")).toBeTruthy();
    const link = screen.getByRole("link", { name: /Account settings/ });
    expect(link.getAttribute("href")).toBe(ACCOUNT_URL);
    expect(link.getAttribute("target")).toBe("_blank");
  });

  it("shows the email address without a name; no settings link without an https address, in development, or logged out", () => {
    openMenu({ me: me({ name: null, accountUrl: "javascript:alert(1)" }) });
    expect(screen.getAllByText("jane@uni.nl").length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: /Account settings/ })).toBeNull();
    cleanup();
    openMenu({ me: me(), dev: true });
    expect(screen.queryByRole("link", { name: /Account settings/ })).toBeNull();
    cleanup();
    openMenu({ me: null });
    expect(screen.queryByRole("link", { name: /Account settings/ })).toBeNull();
  });

  it("opens the Sessions and API keys page, and closes", () => {
    const onOpenSessions = vi.fn();
    render(<AccountMenu client={{} as ResearcherApi} me={me()} onOpenSessions={onOpenSessions} />);
    fireEvent.click(screen.getByRole("button", { name: "Account and settings" }));
    fireEvent.click(screen.getByRole("button", { name: /Sessions and API keys/ }));
    expect(onOpenSessions).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Sessions and API keys/ })).toBeNull();
  });

  it("links a login without a second factor to the account settings to set one up", () => {
    openMenu({ me: me({ twoFactor: { enabled: true, used: false, adminOff: false } }) });
    expect(screen.getByRole("link", { name: /Set one up/ }).getAttribute("href")).toBe(ACCOUNT_URL);
  });

  it("shows how long sensitive actions work without logging in again, only while they do", () => {
    const until = new Date(Date.now() + 12 * 60_000);
    openMenu({ me: me({ stepUp: { until } }) });
    expect(screen.getByText("Sensitive actions: 12 min left")).toBeTruthy();
    cleanup();
    openMenu({ me: me() });
    expect(screen.queryByText(/Sensitive actions/)).toBeNull();
  });

  it("asks who is logged in again when it opens, for an up-to-date time", () => {
    const onRefresh = vi.fn();
    render(<AccountMenu client={{} as ResearcherApi} me={me()} onRefresh={onRefresh} />);
    fireEvent.click(screen.getByRole("button", { name: "Account and settings" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });
});

describe("a login refused for an unconfirmed email address", () => {
  it("links to the account settings, where the address is confirmed", async () => {
    window.history.replaceState(null, "", "/research?loginError=email_unverified");
    vi.stubGlobal("fetch", async (url: string) =>
      url === "/api/auth/options"
        ? new Response(JSON.stringify({ login: true, devMode: false, previous: null, accountUrl: ACCOUNT_URL }))
        : new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }),
    );
    render(<ResearcherGate client={new HttpResearcherApi({ baseUrl: "/api" })}>{() => <p>studies</p>}</ResearcherGate>);
    const link = await screen.findByRole("link", { name: "account settings" });
    expect(link.getAttribute("href")).toBe(ACCOUNT_URL);
    expect(link.parentElement!.textContent).toContain("did not confirm your email address");
  });
});
