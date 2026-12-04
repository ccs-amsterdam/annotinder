// @vitest-environment happy-dom
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AdminListQuery, AdminLogEntry, AdminStudy } from "@annotinder/contracts";
import type { ServerApi } from "../../../api/serverApi";
import { StudiesTab } from "./StudiesTab";
import { LogTab } from "./LogTab";

// The admin's long lists (studies, the log): a page at a time, and searchable.

afterEach(cleanup);

function renderWith(ui: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

const study = (id: number, name: string): AdminStudy => ({
  id,
  name,
  owner: "r@uni.nl",
  created: new Date(),
  archived: false,
  suspendedAt: null,
  units: 0,
  coders: 0,
  answers: 0,
});

describe("the Studies page", () => {
  it("shows the first page, reads the next on 'Show more', and searches", async () => {
    const listStudies = vi.fn(async ({ q, after }: AdminListQuery) => {
      if (q) return { studies: [study(1, "Climate")] };
      return after === undefined ? { studies: [study(3, "Speeches")], next: 3 } : { studies: [study(2, "Tweets")] };
    });
    renderWith(<StudiesTab server={{ listStudies } as unknown as ServerApi} />);

    await screen.findByText(/Speeches/);
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    await screen.findByText(/Tweets/);
    expect(listStudies).toHaveBeenLastCalledWith({ q: "", after: 3 });
    expect(screen.getByText(/Speeches/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Search by name, owner or #id"), { target: { value: "clim" } });
    await screen.findByText(/Climate/);
    expect(listStudies).toHaveBeenLastCalledWith({ q: "clim", after: undefined });
    await waitFor(() => expect(screen.queryByText(/Speeches/)).toBeNull());
  });
});

describe("the Log page", () => {
  it("searches the log", async () => {
    const entry = (id: number, action: string): AdminLogEntry => ({
      id,
      at: new Date(),
      admin: "boss@uni.nl",
      action,
      target: "x",
      details: {},
    });
    const listLog = vi.fn(async ({ q }: AdminListQuery) => ({
      entries: q ? [entry(1, "suspend study")] : [entry(2, "add user"), entry(1, "suspend study")],
    }));
    renderWith(<LogTab server={{ listLog } as unknown as ServerApi} />);

    await screen.findByText("add user");
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Search by admin, action or target"), { target: { value: "suspend" } });
    await waitFor(() => expect(screen.queryByText("add user")).toBeNull());
    expect(screen.getByText("suspend study")).toBeTruthy();
  });
});
