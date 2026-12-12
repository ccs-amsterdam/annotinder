// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  stepUp: { until: null, pin: { set: false, locked: false, declined: false } },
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
    openMenu({ me: me({ stepUp: { until, pin: { set: false, locked: false, declined: false } } }) });
    expect(screen.getByText("Sensitive actions: 12 min left")).toBeTruthy();
    cleanup();
    openMenu({ me: me() });
    expect(screen.queryByText(/Sensitive actions/)).toBeNull();
  });
});

const pinState = (changes: Partial<MeResponse["stepUp"]["pin"]> = {}) => ({
  set: false,
  locked: false,
  declined: false,
  ...changes,
});

/** A client for the PIN dialogs: `getMe` says this step-up state; the PIN calls are mocks. */
function pinClient(stepUp: MeResponse["stepUp"]) {
  return {
    getMe: async () => me({ stepUp }),
    setPin: vi.fn(async () => undefined),
    removePin: vi.fn(async () => undefined),
    confirmPin: vi.fn(async () => ({ until: new Date(Date.now() + 15 * 60_000) })),
    loginUrl: (returnTo: string, options: { stepUp?: boolean }) =>
      `/login?returnTo=${returnTo}&stepUp=${options.stepUp}`,
  };
}

const fresh = () => new Date(Date.now() + 10 * 60_000);

describe("the PIN in the account menu", () => {
  it("offers Set a PIN without one, Change PIN and Remove PIN with one; not in development", () => {
    openMenu({ me: me() });
    expect(screen.getByRole("button", { name: "Set a PIN" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remove PIN" })).toBeNull();
    cleanup();
    openMenu({ me: me({ stepUp: { until: null, pin: pinState({ set: true }) } }) });
    expect(screen.getByRole("button", { name: "Change PIN" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove PIN" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Set a PIN" })).toBeNull();
    cleanup();
    openMenu({ me: me(), dev: true });
    expect(screen.queryByRole("button", { name: /PIN/ })).toBeNull();
  });

  it("sets a PIN of 6 digits or more, typed twice, after a recent sign-in", async () => {
    const client = pinClient({ until: fresh(), pin: pinState() });
    const onRefresh = vi.fn();
    render(<AccountMenu client={client as unknown as ResearcherApi} me={me()} onRefresh={onRefresh} />);
    fireEvent.click(screen.getByRole("button", { name: "Account and settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Set a PIN" }));
    fireEvent.change(await screen.findByLabelText("New PIN"), { target: { value: "12345" } });
    fireEvent.change(screen.getByLabelText("New PIN again"), { target: { value: "12345" } });
    fireEvent.click(screen.getByRole("button", { name: "Set a PIN" }));
    expect((await screen.findByRole("alert")).textContent).toContain("6 digits or more");
    fireEvent.change(screen.getByLabelText("New PIN"), { target: { value: "123456" } });
    fireEvent.change(screen.getByLabelText("New PIN again"), { target: { value: "123457" } });
    fireEvent.click(screen.getByRole("button", { name: "Set a PIN" }));
    expect((await screen.findByRole("alert")).textContent).toContain("differ");
    fireEvent.change(screen.getByLabelText("New PIN again"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Set a PIN" }));
    await waitFor(() => expect(client.setPin).toHaveBeenCalledWith("123456"));
    await waitFor(() => expect(screen.queryByLabelText("New PIN")).toBeNull());
    expect(onRefresh).toHaveBeenCalled();
  });

  it("asks to sign in again first without a recent one, and opens Set a PIN when back", async () => {
    window.history.replaceState(null, "", "/research");
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => undefined);
    const client = pinClient({ until: null, pin: pinState() });
    render(<AccountMenu client={client as unknown as ResearcherApi} me={me()} />);
    fireEvent.click(screen.getByRole("button", { name: "Account and settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Set a PIN" }));
    fireEvent.click(await screen.findByRole("button", { name: "Sign in again" }));
    expect(assign).toHaveBeenCalledWith("/login?returnTo=/research?setPin=1&stepUp=true");
    assign.mockRestore();
    cleanup();
    window.history.replaceState(null, "", "/research?setPin=1");
    render(
      <AccountMenu client={pinClient({ until: fresh(), pin: pinState() }) as unknown as ResearcherApi} me={me()} />,
    );
    expect(await screen.findByLabelText("New PIN")).toBeTruthy();
    expect(window.location.search).toBe("");
  });

  it("changes the PIN with the current one when the sign-in isn't recent", async () => {
    const client = pinClient({ until: null, pin: pinState({ set: true }) });
    render(
      <AccountMenu
        client={client as unknown as ResearcherApi}
        me={me({ stepUp: { until: null, pin: pinState({ set: true }) } })}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Account and settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Change PIN" }));
    fireEvent.change(await screen.findByLabelText("Current PIN"), { target: { value: "111111" } });
    fireEvent.change(screen.getByLabelText("New PIN"), { target: { value: "222222" } });
    fireEvent.change(screen.getByLabelText("New PIN again"), { target: { value: "222222" } });
    fireEvent.click(screen.getByRole("button", { name: "Change PIN" }));
    await waitFor(() => expect(client.setPin).toHaveBeenCalledWith("222222"));
    expect(client.confirmPin).toHaveBeenCalledWith("111111");
  });

  it("removes the PIN", async () => {
    const client = pinClient({ until: fresh(), pin: pinState({ set: true }) });
    render(
      <AccountMenu
        client={client as unknown as ResearcherApi}
        me={me({ stepUp: { until: null, pin: pinState({ set: true }) } })}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Account and settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove PIN" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove PIN" }));
    await waitFor(() => expect(client.removePin).toHaveBeenCalled());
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
