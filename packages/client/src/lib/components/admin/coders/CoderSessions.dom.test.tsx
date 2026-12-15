// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CoderProgress, CoderResponse, SessionsQuery } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { SessionsList } from "./CoderSessions";
import { CodersData } from "./CodersData";

// A coder's sessions (their row's menu on the Coders page): a page at a
// time, newest first, read from the server by the coder's id. The coders'
// data: the deletion requests all at once.

afterEach(cleanup);

const coders = [
  { coder: "aaaa2222", joinedBy: "invited", pseudoId: "fast blue heron", name: "Anna", sessions: 1 },
  { coder: "bbbb3333", joinedBy: "invited", pseudoId: "old red fox", name: "Bob", sessions: 1 },
  { coder: "cccc4444", joinedBy: "invited", pseudoId: "calm green owl", name: "Cleo", sessions: 1 },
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

function renderWith(client: Partial<ResearcherApi>, panel: (stub: ResearcherApi) => React.ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const stub = {
    listCoders: async () => ({ coders, unassigned: { live: null, draft: 0 } }),
    listCoderDeletions: async () => ({ deletions: [] }),
    listDeletionRequests: async () => [],
    ...client,
  } as unknown as ResearcherApi;
  render(<QueryClientProvider client={queryClient}>{panel(stub)}</QueryClientProvider>);
}

const renderSessions = (client: Partial<ResearcherApi>, coder = "aaaa2222") =>
  renderWith(client, (stub) => <SessionsList client={stub} coder={coder} />);

describe("a coder's sessions", () => {
  it("are the coder's, the first page, and the next on 'Show more'", async () => {
    const listSessions = vi.fn(async ({ after }: SessionsQuery = {}) =>
      after === undefined
        ? { sessions: [session(3, "aaaa2222", { answers: 7 })], next: 3 }
        : { sessions: [session(1, "aaaa2222", { answers: 5 })] },
    );
    renderSessions({ listSessions });

    await screen.findByText("7");
    expect(listSessions).toHaveBeenLastCalledWith({ coder: "aaaa2222", after: undefined, limit: 100 });
    fireEvent.click(screen.getByRole("button", { name: "Show more" }));
    await screen.findByText("5");
    expect(listSessions).toHaveBeenLastCalledWith({ coder: "aaaa2222", after: 3, limit: 100 });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Show more" })).toBeNull());
  });

  it("marks a session a researcher coded on the study's link", async () => {
    renderSessions({
      listSessions: async () => ({
        sessions: [session(2, "bbbb3333", { researcher: true }), session(1, "aaaa2222")],
      }),
    });
    const bob = (await screen.findByText("Bob")).closest("tr")!;
    expect(bob.textContent).toContain("researcher");
    expect(screen.getByText("Anna").closest("tr")!.textContent).not.toContain("researcher");
  });
});

describe("the coders' data", () => {
  it("lists every deletion request", async () => {
    const asked = { at: new Date(), postponedAt: null };
    renderWith(
      {
        listDeletionRequests: async () => [
          session(1, "aaaa2222", { deletionRequest: asked }),
          session(2, "bbbb3333", { deletionRequest: asked }),
        ],
      },
      (stub) => <CodersData client={stub} />,
    );
    await screen.findByText("2 coders ask to delete their answers");
    expect(screen.getByRole("button", { name: "Delete all requests" })).toBeTruthy();
    expect(screen.getByText("Anna")).toBeTruthy();
    expect(screen.getByText("Bob")).toBeTruthy();
  });
});
