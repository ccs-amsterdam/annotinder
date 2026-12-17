import type { ReactNode } from "react";
import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  DEFAULT_REOPEN_MINUTES,
  DEFAULT_STUDY_SECURITY,
  type CoderResponse,
  type StudyResponse,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { ConfirmProvider } from "@/components/ui/confirm-dialog";

// What the Coders page's tests share: a study (a team unless said
// otherwise), coders, and a client that answers only some calls.

export const STUDY_KEY = ["admin", "study", 1];

export const study = (extra: Partial<StudyResponse> = {}): StudyResponse => ({
  id: 1,
  publicId: "abcdefghijkl",
  name: "News",
  archived: false,
  kind: "team",
  maxCoders: null,
  selfSignUp: null,
  participantParam: null,
  contactUserId: null,
  showContact: true,
  groupBalance: "each",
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
  blockedAt: null,
  blockMessage: null,
  joinedAt: new Date(0),
  leftAt: null,
  access: "open",
  pseudoId: `pseudo-ID ${id}`,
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
  maxUnits: null,
  sessions: 0,
  groups: {},
  lastActive: null,
  lastSession: null,
  urlDetails: {},
  codingNow: false,
  ...extra,
});

/** A client that answers only these calls: the others fail, so a page keeps showing what is in the cache. */
export const clientWith = (calls: Record<string, unknown>) =>
  new Proxy({ studyId: 1, ...calls } as Record<string, unknown>, {
    get: (target, key: string) => (key in target ? target[key] : () => Promise.reject(new Error(`no ${key}`))),
  }) as unknown as ResearcherApi;

/** Renders a page with its own query cache, holding what the server would have answered (and the app's questions). */
export function withCache(page: ReactNode, cached: [unknown[], unknown][] = []) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  for (const [key, data] of cached) queryClient.setQueryData(key, data);
  render(
    <QueryClientProvider client={queryClient}>
      <ConfirmProvider>{page}</ConfirmProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}
