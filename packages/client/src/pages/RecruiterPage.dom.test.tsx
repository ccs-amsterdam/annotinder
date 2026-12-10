// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { RecruiterView } from "@annotinder/contracts";
import { RecruiterPage } from "./RecruiterPage";

const zero = { started: 0, complete: 0, screenout: 0, quit: 0 };

const VIEW: RecruiterView = {
  title: "News and you",
  live: true,
  links: [
    { secret: "abc123", open: true },
    { secret: "old", open: false },
  ],
  params: [
    { key: "PROLIFIC_PID", name: "participant id", participantId: true, required: true },
    { key: "wave", name: "wave", participantId: false, required: false, values: ["1", "2"], default: "1" },
  ],
  endings: [
    { outcome: "complete", redirectUrl: "https://panel.example/done?pid=$session.participant_id" },
    { outcome: "screenout", redirectUrl: null },
  ],
  total: { started: 10, complete: 6, screenout: 2, quit: 1 },
  days: [
    { day: "2026-12-09", ...zero },
    { day: "2026-12-10", started: 4, complete: 3, screenout: 1, quit: 0 },
  ],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function serve(status: number, body: unknown) {
  const fetched = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(
    async () => new Response(JSON.stringify(body), { status }),
  );
  vi.stubGlobal("fetch", fetched);
  return fetched;
}

describe("the recruiter page", () => {
  it("asks with the secret in a header, and shows the title, the open link, its parameters, endings and counts", async () => {
    const fetched = serve(200, VIEW);
    render(<RecruiterPage apiUrl="/api" publicId="k3v9x2m4q7ta" secret="s3cret" />);

    expect(await screen.findByText("News and you")).toBeTruthy();
    expect(fetched).toHaveBeenCalledWith("/api/recruit/k3v9x2m4q7ta", {
      headers: { "x-recruiter-secret": "s3cret" },
    });
    expect(screen.getByText("Open: participants can start.")).toBeTruthy();
    const links = screen.getAllByTestId("study-link").map((l) => l.textContent);
    expect(links).toEqual([`${window.location.origin}/code/k3v9x2m4q7ta?link=abc123&PROLIFIC_PID=<participant id>`]);
    expect(screen.getByText("The participant's id from the panel")).toBeTruthy();
    expect(screen.getByText(/optional \(default 1\); one of 1, 2/)).toBeTruthy();
    expect(screen.getByText("https://panel.example/done?pid=$session.participant_id")).toBeTruthy();
    expect(screen.getByText(/Not sent anywhere/)).toBeTruthy();
    const counts = screen.getAllByText(/^(Started|Completed|Screened out|Stopped|Not ended yet)$/, { selector: "div" });
    expect(counts.map((c) => `${c.previousSibling?.textContent} ${c.textContent}`)).toEqual([
      "10 Started",
      "6 Completed",
      "2 Screened out",
      "1 Stopped",
      "1 Not ended yet",
    ]);
    // Newest day first
    expect(screen.getAllByRole("row")[1]!.textContent).toBe("2026-12-104310");
  });

  it("says there is nothing here for a wrong or old secret", async () => {
    serve(404, { error: "Nothing here", code: "not_found" });
    render(<RecruiterPage apiUrl="/api" publicId="k3v9x2m4q7ta" secret="old" />);
    expect(await screen.findByText("Nothing here")).toBeTruthy();
  });
});
