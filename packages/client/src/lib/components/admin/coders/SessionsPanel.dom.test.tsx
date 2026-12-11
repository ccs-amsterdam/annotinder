// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CoderProgress, CoderResponse, SessionsQuery } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { SessionsPanel } from "./SessionsPanel";

// The Sessions panel: the sessions a page at a time, newest first, found by
// their coder on the server; the deletion requests all at once.

afterEach(cleanup);

const coders = [
  { coder: "aaaa2222", joinedBy: "invited", pseudonym: "fast blue heron", name: "Anna", sessions: 1 },
  { coder: "bbbb3333", joinedBy: "invited", pseudonym: "old red fox", name: "Bob", sessions: 1 },
  { coder: "cccc4444", joinedBy: "invited", pseudonym: "calm green owl", name: "Cleo", sessions: 1 },
] as CoderResponse[];

const session = (id: number, coder: string, extra: Partial<CoderProgress> = {}) =>
  ({
    id,
    coder,
    linkId: 1,
    researcher: false,
    linkLabel: "link",
    started: new Date(),
    lastActive: null,
    answers: 0,
    finished: [],
    testUnits: {},
    variables: {},
    ended: null,
    deletionRequest: null,
    session: {},
    display: [],
    ...extra,
  }) as CoderProgress;

function renderPanel(client: Partial<ResearcherApi>) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const stub = {
    listCoders: async () => ({ coders, unassigned: { live: null, draft: 0 } }),
    listCoderDeletions: async () => ({ deletions: [] }),
    listDeletionRequests: async () => [],
    ...client,
  } as unknown as ResearcherApi;
  render(
    <QueryClientProvider client={queryClient}>
      <SessionsPanel client={stub} />
    </QueryClientProvider>,
  );
}

describe("the Sessions panel", () => {
  it("shows the first page, reads the next on 'Show more', and searches on the server", async () => {
    const listSessions = vi.fn(async ({ q, after }: SessionsQuery = {}) => {
      if (q) return { sessions: [session(1, "aaaa2222")] };
      return after === undefined
        ? { sessions: [session(3, "cccc4444")], next: 3 }
        : { sessions: [session(2, "bbbb3333")] };
    });
    renderPanel({ listSessions });

    await screen.findByText("Cleo");
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    await screen.findByText("Bob");
    expect(listSessions).toHaveBeenLastCalledWith({ q: "", after: 3, limit: 100 });
    expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Search sessions by coder"), { target: { value: "ann" } });
    await screen.findByText("Anna");
    expect(listSessions).toHaveBeenLastCalledWith({ q: "ann", after: undefined, limit: 100 });
    await waitFor(() => expect(screen.queryByText("Cleo")).toBeNull());
  });

  it("marks a session a researcher coded on the study's link", async () => {
    renderPanel({
      listSessions: async () => ({
        sessions: [session(2, "bbbb3333", { researcher: true }), session(1, "aaaa2222")],
      }),
    });
    const bob = (await screen.findByText("Bob")).closest("tr")!;
    expect(bob.textContent).toContain("researcher");
    expect(screen.getByText("Anna").closest("tr")!.textContent).not.toContain("researcher");
  });

  it("lists every deletion request, whatever page of sessions shows", async () => {
    const asked = { at: new Date(), postponedAt: null };
    renderPanel({
      listSessions: async () => ({ sessions: [session(3, "cccc4444")], next: 3 }),
      listDeletionRequests: async () => [
        session(1, "aaaa2222", { deletionRequest: asked }),
        session(2, "bbbb3333", { deletionRequest: asked }),
      ],
    });
    await screen.findByText("2 coders ask to delete their answers");
    expect(screen.getByRole("button", { name: "Delete all requests" })).toBeTruthy();
    expect(screen.getByText("Anna")).toBeTruthy();
    expect(screen.getByText("Bob")).toBeTruthy();
  });
});
