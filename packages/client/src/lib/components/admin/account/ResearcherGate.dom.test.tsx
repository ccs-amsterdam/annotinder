// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HttpResearcherApi } from "../../../api/httpResearcherApi";
import { ResearcherGate } from "./ResearcherGate";

// A login session that ends while the researcher is at work: the page and
// its unsaved edits stay, and a banner asks them to log in again.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ResearcherGate", () => {
  it("reports activity while logged in; when the session ends, keeps the page and asks to log in again", async () => {
    const asked: string[] = [];
    let loggedIn = true;
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(url);
      if (!loggedIn) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 });
      if (url === "/api/auth/activity") return new Response(null, { status: 204 });
      return new Response(JSON.stringify({ email: "jane@uni.nl", linkNeeded: false }), { status: 200 });
    });
    const api = new HttpResearcherApi({ baseUrl: "/api" });
    render(<ResearcherGate client={api}>{() => <textarea defaultValue="unsaved edits" />}</ResearcherGate>);
    expect(await screen.findByDisplayValue("unsaved edits")).toBeTruthy();
    // The page opening counts as activity: reported just after it renders
    await waitFor(() => expect(asked).toEqual(["/api/me", "/api/auth/activity"]));

    loggedIn = false;
    await act(() => expect(api.forStudy(1).listLinks()).rejects.toMatchObject({ status: 401 }));
    expect(screen.getByRole("alert").textContent).toContain("Your login has ended");
    expect(screen.getByRole("button", { name: /Log in again/ })).toBeTruthy();
    expect(screen.getByDisplayValue("unsaved edits")).toBeTruthy();
  });

  it("says why a step-up login didn't work while staying logged in (no endless loop back to the provider)", async () => {
    window.history.replaceState(null, "", "/research?loginError=step_up_failed");
    vi.stubGlobal("fetch", async (url: string) =>
      url === "/api/auth/activity"
        ? new Response(null, { status: 204 })
        : new Response(JSON.stringify({ email: "jane@uni.nl", linkNeeded: false }), { status: 200 }),
    );
    render(<ResearcherGate client={new HttpResearcherApi({ baseUrl: "/api" })}>{() => <p>studies</p>}</ResearcherGate>);
    expect(await screen.findByText("studies")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("didn't ask you to sign in again");
    window.history.replaceState(null, "", "/");
  });
  describe("a sensitive action that needs a recent login (step-up)", () => {
    type Pin = { set: boolean; locked: boolean; declined: boolean };
    /** The server: `/study/1/links` needs a step-up; the user's PIN is `pin`; `confirm` answers the PIN. */
    function serve(pin: Pin, confirm: () => Response = () => new Response(JSON.stringify({ until: new Date() }))) {
      const asked: { url: string; body?: string }[] = [];
      vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
        asked.push({ url, ...(typeof init?.body === "string" ? { body: init.body } : {}) });
        if (url === "/api/auth/activity" || url === "/api/me/pin/decline") return new Response(null, { status: 204 });
        if (url === "/api/me/pin/confirm") return confirm();
        if (url === "/api/study/1/links")
          return new Response(JSON.stringify({ error: "Confirm it's you", code: "step_up_required" }), { status: 403 });
        return new Response(JSON.stringify({ email: "jane@uni.nl", linkNeeded: false, stepUp: { until: null, pin } }), {
          status: 200,
        });
      });
      const assign = vi.fn();
      vi.stubGlobal("location", { ...window.location, assign, href: "http://localhost/research/admin" });
      return { asked, assign };
    }

    async function refused() {
      const api = new HttpResearcherApi({ baseUrl: "/api" });
      render(<ResearcherGate client={api}>{() => <p>studies</p>}</ResearcherGate>);
      expect(await screen.findByText("studies")).toBeTruthy();
      await act(() => expect(api.forStudy(1).listLinks()).rejects.toMatchObject({ status: 403 }));
      return within(await screen.findByRole("dialog", { name: "Confirm it's you" }));
    }

    it("the first time, says what it is and offers a PIN; Not now is kept, then signs in again", async () => {
      const { asked, assign } = serve({ set: false, locked: false, declined: false });
      let dialog = await refused();
      expect(dialog.getByText(/A PIN makes it quicker/)).toBeTruthy();
      fireEvent.click(dialog.getByRole("button", { name: "Sign in and set a PIN" }));
      expect(assign).toHaveBeenCalledWith("/api/auth/login?returnTo=%2Fresearch%2Fadmin%3FsetPin%3D1&stepUp=1");
      cleanup();
      dialog = await refused();
      fireEvent.click(dialog.getByRole("button", { name: "Not now" }));
      await waitFor(() =>
        expect(assign).toHaveBeenLastCalledWith("/api/auth/login?returnTo=%2Fresearch%2Fadmin&stepUp=1"),
      );
      expect(asked.map((a) => a.url)).toContain("/api/me/pin/decline");
    });

    it("after Not now: signs in again, or is closed", async () => {
      const { assign } = serve({ set: false, locked: false, declined: true });
      let dialog = await refused();
      fireEvent.click(dialog.getByRole("button", { name: "Close" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(assign).not.toHaveBeenCalled();
      cleanup();
      dialog = await refused();
      fireEvent.click(dialog.getByRole("button", { name: "Sign in again" }));
      expect(assign).toHaveBeenCalledWith("/api/auth/login?returnTo=%2Fresearch%2Fadmin&stepUp=1");
    });

    it("with a PIN: entered instead of signing in again", async () => {
      const { asked, assign } = serve({ set: true, locked: false, declined: false });
      const dialog = await refused();
      fireEvent.change(dialog.getByLabelText("PIN"), { target: { value: "123456" } });
      fireEvent.click(dialog.getByRole("button", { name: "Confirm" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(asked.find((a) => a.url === "/api/me/pin/confirm")?.body).toBe(JSON.stringify({ pin: "123456" }));
      expect(assign).not.toHaveBeenCalled();
    });

    it("a wrong PIN says how many tries are left; after the last, sign in again", async () => {
      let left = 1;
      serve({ set: true, locked: false, declined: false }, () =>
        left-- > 0
          ? new Response(JSON.stringify({ error: "That PIN isn't right", code: "pin_wrong", triesLeft: 1 }), {
              status: 403,
            })
          : new Response(JSON.stringify({ error: "Your PIN stopped working", code: "pin_locked" }), { status: 403 }),
      );
      const dialog = await refused();
      fireEvent.change(dialog.getByLabelText("PIN"), { target: { value: "000000" } });
      fireEvent.click(dialog.getByRole("button", { name: "Confirm" }));
      expect((await dialog.findByRole("alert")).textContent).toBe("That PIN isn't right. 1 try left.");
      fireEvent.change(dialog.getByLabelText("PIN"), { target: { value: "000001" } });
      fireEvent.click(dialog.getByRole("button", { name: "Confirm" }));
      await waitFor(() => expect(dialog.getByRole("alert").textContent).toContain("stopped working"));
      expect(dialog.queryByLabelText("PIN")).toBeNull();
      expect(dialog.getByRole("button", { name: "Sign in again instead" })).toBeTruthy();
    });

    it("a PIN that stopped working: sign in again", async () => {
      serve({ set: true, locked: true, declined: false });
      const dialog = await refused();
      expect(dialog.getByText(/stopped working after too many wrong tries/)).toBeTruthy();
      expect(dialog.getByRole("button", { name: "Sign in again" })).toBeTruthy();
    });
  });
});
