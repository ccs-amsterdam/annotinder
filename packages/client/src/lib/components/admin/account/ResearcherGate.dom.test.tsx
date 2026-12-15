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
  it("a sensitive action that needs a recent login asks to sign in again, back to this page (step-up)", async () => {
    vi.stubGlobal("fetch", async (url: string) => {
      if (url === "/api/auth/activity") return new Response(null, { status: 204 });
      if (url === "/api/study/1/links")
        return new Response(JSON.stringify({ error: "Confirm it's you", code: "step_up_required" }), { status: 403 });
      return new Response(JSON.stringify({ email: "jane@uni.nl", linkNeeded: false }), { status: 200 });
    });
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign, href: "http://localhost/research/admin" });
    const api = new HttpResearcherApi({ baseUrl: "/api" });
    const refused = async () => {
      render(<ResearcherGate client={api}>{() => <p>studies</p>}</ResearcherGate>);
      expect(await screen.findByText("studies")).toBeTruthy();
      await act(() => expect(api.forStudy(1).listLinks()).rejects.toMatchObject({ status: 403 }));
      return within(await screen.findByRole("dialog", { name: "Confirm it's you" }));
    };
    let dialog = await refused();
    fireEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(assign).not.toHaveBeenCalled();
    cleanup();
    dialog = await refused();
    fireEvent.click(dialog.getByRole("button", { name: "Sign in again" }));
    expect(assign).toHaveBeenCalledWith("/api/auth/login?returnTo=%2Fresearch%2Fadmin&stepUp=1");
  });

  it("a study that asks for a second factor asks to sign in again with one", async () => {
    vi.stubGlobal("fetch", async (url: string) => {
      if (url === "/api/auth/activity") return new Response(null, { status: 204 });
      if (url === "/api/study/1/links")
        return new Response(JSON.stringify({ error: "Second factor", code: "second_factor_required" }), {
          status: 403,
        });
      return new Response(JSON.stringify({ email: "jane@uni.nl", linkNeeded: false }), { status: 200 });
    });
    const api = new HttpResearcherApi({ baseUrl: "/api" });
    render(<ResearcherGate client={api}>{() => <p>studies</p>}</ResearcherGate>);
    expect(await screen.findByText("studies")).toBeTruthy();
    await act(() => expect(api.forStudy(1).listLinks()).rejects.toMatchObject({ status: 403 }));
    const dialog = await screen.findByRole("dialog", { name: "Confirm it's you" });
    expect(dialog.textContent).toContain("sign in again with one");
  });
});
