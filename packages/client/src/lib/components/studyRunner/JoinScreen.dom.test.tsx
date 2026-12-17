// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { JoinScreen } from "./JoinScreen";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const rita = { name: "Rita", email: "rita@uni.nl", contact: true, studies: 2 };

function serve(researcherOf: number | null, calls: string[] = []) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      calls.push(url);
      return url.endsWith("/check")
        ? json({ title: "Expert coding", researchers: [rita], researcherOf })
        : json({ link: "secret" });
    }),
  );
}

describe("the join screen", () => {
  it("shows the study and its researchers, and joins only on Join", async () => {
    const calls: string[] = [];
    serve(null, calls);
    const onJoined = vi.fn();
    render(<JoinScreen apiUrl="/api" request={{ deployment: "abc", link: "secret" }} onJoined={onJoined} />);
    expect(await screen.findByText("Expert coding")).toBeTruthy();
    expect(screen.getByText("rita@uni.nl")).toBeTruthy();
    expect(screen.getByText("Contact person · 2 team studies together")).toBeTruthy();
    expect(screen.getByText(/you and the researchers will see each other's name and email address/)).toBeTruthy();
    expect(calls).toEqual(["/api/coder/join/check"]);
    fireEvent.click(screen.getByRole("button", { name: "Join" }));
    await waitFor(() => expect(onJoined).toHaveBeenCalledWith("secret"));
  });

  it("goes back home on Not now, storing nothing", async () => {
    const calls: string[] = [];
    serve(null, calls);
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    render(<JoinScreen apiUrl="/api" request={{ deployment: "abc" }} onJoined={() => {}} />);
    fireEvent.click(await screen.findByRole("button", { name: "Not now" }));
    expect(assign).toHaveBeenCalledWith("/code");
    expect(calls).toEqual(["/api/coder/join/check"]);
  });

  it("offers a researcher of the study to join as a coder, or preview", async () => {
    serve(12);
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    render(<JoinScreen apiUrl="/api" request={{ deployment: "abc" }} onJoined={() => {}} />);
    expect(await screen.findByText("You're a researcher on this study")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Join as a coder" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(assign).toHaveBeenCalledWith("/research/studies/12/preview");
  });
});
