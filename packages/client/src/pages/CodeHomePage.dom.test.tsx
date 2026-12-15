// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { CodeHomePage } from "./CodeHomePage";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const study = (deployment: string, kind: "team" | "crowd", title: string) => ({
  deployment,
  kind,
  title,
  started: null,
  lastActive: null,
  ended: null,
  units: 0,
});
const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe("the coder's home", () => {
  it("lists a team's studies of the login apart from the crowd studies of this device", async () => {
    localStorage.setItem("annotinder:studies", JSON.stringify([{ deployment: "crowd0000001", params: {} }]));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.endsWith("/coder/sessions")
          ? json([study("team00000001", "team", "Expert coding")])
          : json(study("crowd0000001", "crowd", "Panel survey")),
      ),
    );
    render(<CodeHomePage apiUrl="/api" />);
    const team = await screen.findByRole("region", { name: "Your team studies" });
    expect(within(team).getByText("Expert coding")).toBeTruthy();
    const here = screen.getByRole("region", { name: "On this device" });
    expect(within(here).getByText("Panel survey")).toBeTruthy();
  });
});
