// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SessionErrorScreen } from "./SessionNotices";

// A device with the session of a team's coder not linked to an account
// (docs/coder-identity.md §5): sign in, then the join screen claims the coder.

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const props = {
  error: "Sign in to go on",
  errorCode: "claim_device",
  onStartNewSession: () => {},
  onCodeAnyway: () => {},
  baseUrl: "/api/d/abc",
};

function serve(signedIn: boolean, calls: string[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push(`${init.method} ${url}`);
      if (!signedIn) return new Response(JSON.stringify({ error: "Log in", code: "auth_required" }), { status: 401 });
      const body = url.endsWith("/check")
        ? { title: "Expert coding", researchers: [], researcherOf: null }
        : { link: "s" };
      return new Response(JSON.stringify(body), { status: 200 });
    }),
  );
}

describe("a device's own session", () => {
  it("asks to sign in first", async () => {
    serve(false, []);
    render(<SessionErrorScreen {...props} onRetry={() => {}} />);
    expect(await screen.findByText("Sign in to go on")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeTruthy();
  });

  it("joins as the session's coder on the deployment's API, then goes on", async () => {
    const calls: string[] = [];
    serve(true, calls);
    const onRetry = vi.fn();
    render(<SessionErrorScreen {...props} onRetry={onRetry} />);
    fireEvent.click(await screen.findByRole("button", { name: "Join" }));
    await waitFor(() => expect(onRetry).toHaveBeenCalled());
    expect(calls).toEqual(["POST /api/d/abc/claim/check", "POST /api/d/abc/claim"]);
  });
});
