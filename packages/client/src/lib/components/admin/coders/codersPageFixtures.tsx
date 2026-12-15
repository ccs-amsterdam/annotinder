import type { ReactNode } from "react";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  DEFAULT_REOPEN_MINUTES,
  DEFAULT_STUDY_SECURITY,
  type CoderChange,
  type CoderResponse,
  type StudyResponse,
} from "@annotinder/contracts";
import { ResearcherApiError, type ResearcherApi } from "../../../api/httpResearcherApi";

// What the Coders page's tests share: a study, coders, a client that
// answers only some calls, and the server's question about coders who are in.

export const STUDY_KEY = ["admin", "study", 1];

export const study = (extra: Partial<StudyResponse> = {}): StudyResponse => ({
  id: 1,
  publicId: "abcdefghijkl",
  name: "News",
  archived: false,
  join: null,
  deployedJoin: null,
  created: new Date(0),
  reopenMinutes: DEFAULT_REOPEN_MINUTES,
  finishMinutes: null,
  finishBy: null,
  redirectUrls: {},
  security: DEFAULT_STUDY_SECURITY,
  ...extra,
});

export const coder = (id: string, extra: Partial<CoderResponse> = {}): CoderResponse => ({
  coder: id,
  joinedBy: "invited",
  distribution: "all",
  blockedAt: null,
  blockMessage: null,
  access: "open",
  pseudonym: `pseudonym ${id}`,
  name: `Coder ${id}`,
  email: `${id}@uni.nl`,
  emailVerifiedAt: null,
  participantId: null,
  created: new Date(0),
  assigned: 0,
  assignedDraft: 0,
  draftDiffers: false,
  done: 0,
  remaining: 0,
  sessions: 0,
  lastActive: null,
  codingNow: false,
  ...extra,
});

/** A client that answers only these calls: the others fail, so a page keeps showing what is in the cache. */
export const clientWith = (calls: Record<string, unknown>) =>
  new Proxy({ studyId: 1, ...calls } as Record<string, unknown>, {
    get: (target, key: string) => (key in target ? target[key] : () => Promise.reject(new Error(`no ${key}`))),
  }) as unknown as ResearcherApi;

/** Renders a page with its own query cache, holding what the server would have answered. */
export function withCache(page: ReactNode, cached: [unknown[], unknown][] = []) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  for (const [key, data] of cached) queryClient.setQueryData(key, data);
  render(<QueryClientProvider client={queryClient}>{page}</QueryClientProvider>);
  return queryClient;
}

/** A change that affects coders who are in. */
export const change = (extra: Partial<CoderChange> = {}): CoderChange => ({
  choice: null,
  choices: ["keep", "block"],
  affected: { canContinue: 6, reopenable: 2, finished: 14 },
  ...extra,
});

/** The server's refusal of a save that needs an answer about coders who are in. */
export const asksAbout = (asked: CoderChange) =>
  new ResearcherApiError(409, "Choose what happens to the coders who are in", {
    error: "Choose what happens to the coders who are in",
    code: "existing_coders_choice",
    change: asked,
  });
