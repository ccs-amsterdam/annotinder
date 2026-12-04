// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { SearchListQuery, StudyResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../api/httpResearcherApi";
import { StudyList } from "./StudyList";

// The researcher's studies list: a page at a time, newest first, and searched on the server.

afterEach(cleanup);

const study = (id: number, name: string) => ({ id, name, archived: false, created: new Date() }) as StudyResponse;

function renderList(listStudyPage: (query: SearchListQuery) => Promise<object>) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const client = { listStudyPage } as unknown as ResearcherApi;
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
});
