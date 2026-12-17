// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { MeResponse, SearchListQuery, StudyResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../api/httpResearcherApi";
import type { ServerApi } from "../../api/serverApi";
import { StudyList } from "./StudyList";

// The researcher's studies list: a page at a time, newest first, and searched on the server.

afterEach(cleanup);

const study = (id: number, name: string, kind: StudyResponse["kind"] = "crowd") =>
  ({ id, name, kind, archived: false, created: new Date() }) as StudyResponse;

function renderList(listStudyPage: (query: SearchListQuery) => Promise<object>, calls: object = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const client = { listStudyPage, ...calls } as unknown as ResearcherApi;
  render(
    <QueryClientProvider client={queryClient}>
      <StudyList client={client} onSelectStudy={() => {}} />
    </QueryClientProvider>,
  );
}

describe("the studies list", () => {
  it("shows the first page, reads the next on 'Show more', and searches on the server", async () => {
    const listStudyPage = vi.fn(async ({ q, after }: SearchListQuery) => {
      if (q) return { studies: [study(1, "Climate")] };
      return after === undefined ? { studies: [study(3, "Speeches")], next: 3 } : { studies: [study(2, "Tweets")] };
    });
    renderList(listStudyPage);

    await screen.findByText("Speeches");
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    await screen.findByText("Tweets");
    expect(listStudyPage).toHaveBeenLastCalledWith({ q: "", after: 3, limit: 60 });
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Search studies"), { target: { value: "clim" } });
    await screen.findByText("Climate");
    expect(listStudyPage).toHaveBeenLastCalledWith({ q: "clim", after: undefined, limit: 60 });
    await waitFor(() => expect(screen.queryByText("Speeches")).toBeNull());
  });

  it("says when a search finds nothing, and when there are no studies at all", async () => {
    renderList(async ({ q }) => ({ studies: q ? [] : [study(3, "Speeches")] }));
    await screen.findByText("Speeches");
    fireEvent.change(screen.getByLabelText("Search studies"), { target: { value: "nothing" } });
    await screen.findByText("No matching studies");
    cleanup();

    renderList(async () => ({ studies: [] }));
    await screen.findByText("No studies yet");
    expect(screen.queryByLabelText("Search studies")).toBeNull();
  });

  it("says who each study's coders are", async () => {
    renderList(async () => ({ studies: [study(3, "Speeches", "team"), study(2, "Tweets")] }));
    await screen.findByText("Speeches");
    expect(screen.getByText("A team")).toBeTruthy();
    expect(screen.getByText("A crowd")).toBeTruthy();
  });

  it("copies a study from its menu: what to copy, then the new study's name and who its coders are", async () => {
    const copyStudy = vi.fn(async () => study(4, "Speeches 2", "team"));
    renderList(async () => ({ studies: [study(3, "Speeches")] }), { copyStudy });
    await screen.findByText("Speeches");
    fireEvent.keyDown(screen.getByRole("button", { name: "Actions for Speeches" }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Copy…" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "The units" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.change(screen.getByPlaceholderText(/Sentiment Analysis/), { target: { value: "Speeches 2" } });
    fireEvent.click(screen.getByRole("radio", { name: /A team/ }));
    expect(screen.queryByRole("checkbox", { name: /Extra security/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Copy study" }));
    await waitFor(() =>
      expect(copyStudy).toHaveBeenCalledWith(3, { name: "Speeches 2", kind: "team", design: true, units: false }),
    );
  });
});

describe("what the researcher uses of their plan", () => {
  const me = (studies: number, units: number): MeResponse =>
    ({
      email: "jane@uni.nl",
      name: null,
      accountUrl: null,
      role: "researcher",
      limits: { studies: 10 },
      usage: { studies, units },
      researcherRequest: null,
      canRequestResearcher: false,
      twoFactor: { enabled: true, used: true, adminOff: false },
      stepUp: { until: null },
      linkNeeded: false,
    }) as MeResponse;

  it("is read anew when the list is shown, and when it reloads (a study made or deleted)", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const client = { listStudyPage: async () => ({ studies: [study(1, "Climate")] }) } as unknown as ResearcherApi;
    let fresh = me(2, 30);
    const getMe = vi.fn(async () => fresh);
    function Page() {
      const [current, setMe] = useState(me(1, 10));
      return (
        <StudyList
          client={client}
          onSelectStudy={() => {}}
          me={current}
          server={{ getMe } as unknown as ServerApi}
          onMe={setMe}
        />
      );
    }
    render(
      <QueryClientProvider client={queryClient}>
        <Page />
      </QueryClientProvider>,
    );
    expect(await screen.findByText("You have 2 studies with 30 units.")).toBeTruthy();
    fresh = me(3, 45);
    await act(() => queryClient.invalidateQueries());
    expect(await screen.findByText("You have 3 studies with 45 units.")).toBeTruthy();
  });
});
