// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { LogPageQuery, StudyChange } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { StudyHistory, StudyHistoryButton } from "./StudyHistory";

// The study's history, from the Overview's button: who changed what and how,
// in plain words, newest first, with more on request.

afterEach(cleanup);

const change = (id: number, what: string, changes: Partial<StudyChange> = {}): StudyChange => ({
  id,
  at: new Date(),
  what,
  by: "Jane Doe",
  via: "web",
  keyName: null,
  details: {},
  ...changes,
});

const FIRST = [
  change(5, "deployed", { details: { version: 3 } }),
  change(4, "units_uploaded", { via: "key", keyName: "laptop R", details: { units: 200, replaced: 20 } }),
  change(3, "design_saved", { via: "mcp", keyName: "Claude" }),
];
const MORE = [change(2, "coders_deleted", { by: null, details: { count: 2 } }), change(1, "study_created")];

function renderHistory(button = false) {
  const getStudyHistory = vi.fn(async ({ before }: LogPageQuery = {}) =>
    before === undefined ? { changes: FIRST, next: 3 } : { changes: MORE },
  );
  const client = { studyId: 4, getStudyHistory } as unknown as ResearcherApi;
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      {button ? <StudyHistoryButton client={client} /> : <StudyHistory client={client} />}
    </QueryClientProvider>,
  );
  return getStudyHistory;
}

describe("the study's history", () => {
  it("is behind a button: loaded only when its dialog opens", async () => {
    const getStudyHistory = renderHistory(true);
    expect(getStudyHistory).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Study history…" }));
    expect(await screen.findByRole("dialog", { name: "Study history" })).toBeTruthy();
    expect(getStudyHistory).toHaveBeenCalledTimes(1);
  });

  it("says who changed what, and how: in the web client, with an API key, or by an AI assistant", async () => {
    renderHistory();
    expect(await screen.findByText("Deployed version 3")).toBeTruthy();
    expect(screen.getByText("Uploaded 200 units (20 replaced)")).toBeTruthy();
    expect(screen.getByText("· Jane Doe with API key 'laptop R'")).toBeTruthy();
    expect(screen.getByText("· Jane Doe via Claude")).toBeTruthy();
  });

  it("shows older changes on request, until there are none", async () => {
    const getStudyHistory = renderHistory();
    fireEvent.click(await screen.findByRole("button", { name: "Show more" }));
    expect(await screen.findByText("Deleted the data of 2 coders")).toBeTruthy();
    expect(screen.getByText("· Someone")).toBeTruthy();
    expect(getStudyHistory).toHaveBeenLastCalledWith({ before: 3, limit: 20 });
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
  });
});
