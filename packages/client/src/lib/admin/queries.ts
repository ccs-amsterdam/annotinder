import { useMemo } from "react";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InvalidateQueryFilters,
  type QueryClient,
  type UseInfiniteQueryResult,
  type InfiniteData,
  type UseMutationResult,
  type UseQueryResult,
} from "@tanstack/react-query";
import type {
  CodersUpdate,
  MeResponse,
  DistributionResponse,
  DistributionWrite,
  StudyCopy,
  StudyKind,
  AccountActivityPage,
  StudyHistory,
  CoderUnits,
  CoderUnitsAssign,
  AssignmentsImport,
  DivideUnits,
  DivideUnitsResult,
  ResultsAgreement,
  ResultsAnswers,
  ResultsCoders,
  ResultsUnit,
  ResultsUnits,
  DesignVersionMeta,
  DeploymentVersion,
  DeploymentStatus,
  PendingChanges,
  CoderDeletion,
  DesignVersion,
  DesignWrite,
  LinkResponse,
  RecruiterPage,
  CoderProgress,
  CoderList,
  CoderPatch,
  CoderResponse,
  CodersCreate,
  CodersCreated,
  DeleteCoders,
  StudyUser,
  StudyKey,
  StudyKeySettings,
  StudyKeySettingsWrite,
  StudyUserResponse,
  ResetAnnotations,
  UnitResponse,
  DeploymentPlan,
  DeploymentResponse,
  StudyOverview,
  StudyResponse,
  StudyCreate,
  StudyWrite,
  ExampleSummary,
  StudyFromExample,
  RecipeInput,
  UnitField,
  UnitMeta,
  UnitPage,
  UnitsCreateBody,
  SetGroupResponse,
  SetGroupWrite,
  LoginSession,
  Connection,
  StudyTopic,
} from "@annotinder/contracts";
import { ResearcherApiError, type ResearcherApi, type UnitPageQuery } from "../api/httpResearcherApi";
import { coderNames, type CoderNames } from "./coderNames";
import { usePagedList } from "./usePagedList";

// TanStack Query hooks over `ResearcherApi` for the researcher UI
// (docs/client.md §7). Each hook takes the API client as an argument, not
// from context: only a `QueryClientProvider` is needed (AdminApp.tsx has one).
// Query keys share prefixes, so invalidating a study's key refreshes all of it.

const keys = {
  loginSessions: ["admin", "me", "sessions"] as const,
  connections: ["admin", "me", "connections"] as const,
  accountActivity: ["admin", "me", "activity"] as const,
  history: (studyId?: number) => ["admin", "study", studyId ?? "current", "history"] as const,
  studies: ["admin", "studies"] as const,
  examples: ["admin", "examples"] as const,
  study: (id?: number) => ["admin", "study", id ?? "current"] as const,
  studyUsers: (id: number) => ["admin", "study", id, "users"] as const,
  studyKeys: (id?: number) => ["admin", "study", id ?? "current", "keys"] as const,
  studyKeySettings: (id?: number) => ["admin", "study", id ?? "current", "key-settings"] as const,
  designVersions: (studyId?: number) => ["admin", "study", studyId ?? "current", "designVersions"] as const,
  designVersion: (studyId: number | undefined, id: number) =>
    ["admin", "study", studyId ?? "current", "designVersion", id] as const,
  // Fields and pages share the units prefix: invalidating units refreshes them too
  units: (studyId?: number) => ["admin", "study", studyId ?? "current", "units"] as const,
  unitFields: (studyId?: number) => ["admin", "study", studyId ?? "current", "units", "fields"] as const,
  unitPages: (studyId?: number) => ["admin", "study", studyId ?? "current", "units", "page"] as const,
  sets: (studyId?: number) => ["admin", "study", studyId ?? "current", "sets"] as const,
  coders: (studyId?: number) => ["admin", "study", studyId ?? "current", "coders"] as const,
  sessions: (studyId?: number) => ["admin", "study", studyId ?? "current", "sessions"] as const,
  distribution: (studyId?: number) => ["admin", "study", studyId ?? "current", "coders", "distribution"] as const,
  coderDeletions: (studyId?: number) => ["admin", "study", studyId ?? "current", "coders", "deletions"] as const,
  deployment: (studyId?: number) => ["admin", "study", studyId ?? "current", "deployment"] as const,
  pending: (studyId?: number) => ["admin", "study", studyId ?? "current", "deployment", "pending"] as const,
  deploymentStatus: (studyId?: number) => ["admin", "study", studyId ?? "current", "deployment", "status"] as const,
  deploymentVersions: (studyId?: number) => ["admin", "study", studyId ?? "current", "deployment", "versions"] as const,
  links: (studyId?: number) => ["admin", "study", studyId ?? "current", "links"] as const,
  recruiter: (studyId?: number) => ["admin", "study", studyId ?? "current", "links", "recruiter"] as const,
  /** Who is logged in (the account, not a study's). */
  me: ["admin", "me"] as const,
  overview: (studyId?: number) => ["admin", "study", studyId ?? "current", "overview"] as const,
  results: (studyId: number | undefined, view: string) =>
    ["admin", "study", studyId ?? "current", "results", view] as const,
};

/**
 * What each live update's topic (contracts `StudyTopic`, admin/studyEvents.ts)
 * refreshes: the queries that show it. The Results page's views are only
 * marked stale (its Refresh asks again; they are costly to compute).
 */
function topicQueries(studyId: number | undefined): Record<StudyTopic, InvalidateQueryFilters[]> {
  const study = keys.study(studyId);
  const sessions = [{ queryKey: keys.sessions(studyId) }, { queryKey: keys.overview(studyId) }];
  return {
    study: [{ queryKey: study, exact: true }, { queryKey: keys.studies }, { queryKey: [...study, "users"] }],
    design: [
      { queryKey: keys.designVersions(studyId) },
      { queryKey: [...study, "designVersion"] },
      { queryKey: keys.pending(studyId) },
      { queryKey: keys.unitFields(studyId) },
    ],
    units: [
      { queryKey: keys.units(studyId) },
      { queryKey: keys.sets(studyId) },
      { queryKey: keys.coders(studyId) },
      { queryKey: keys.pending(studyId) },
      { queryKey: keys.overview(studyId) },
    ],
    coders: [{ queryKey: keys.coders(studyId) }, ...sessions],
    links: [{ queryKey: keys.links(studyId) }],
    deployment: [{ queryKey: keys.deployment(studyId) }, { queryKey: keys.overview(studyId) }],
    // Coders at work: their progress, the links' uses, the counts
    results: [
      ...sessions,
      { queryKey: keys.coders(studyId) },
      { queryKey: keys.links(studyId) },
      { queryKey: [...study, "results"], refetchType: "none" },
    ],
    history: [{ queryKey: keys.history(studyId) }],
    keys: [{ queryKey: keys.studyKeys(studyId) }, { queryKey: keys.studyKeySettings(studyId) }],
  };
}

/** Refreshes what shows these topics of the study (a live update). */
export async function invalidateStudyTopics(
  queryClient: QueryClient,
  studyId: number | undefined,
  topics: readonly StudyTopic[],
): Promise<void> {
  const queries = topicQueries(studyId);
  await Promise.all(topics.flatMap((topic) => queries[topic].map((filters) => queryClient.invalidateQueries(filters))));
}

/** Every study the researcher reaches (to pick one); the studies list reads them in pages (`useStudyPages`). */
export function useStudiesQuery(client: ResearcherApi): UseQueryResult<StudyResponse[]> {
  return useQuery({ queryKey: keys.studies, queryFn: () => client.listStudies() });
}

/** Studies per page of the studies list. */
const STUDIES_PAGE = 60;

/** The studies `q` finds (by name, or a number by id), newest first, a page at a time. */
export function useStudyPages(client: ResearcherApi, q: string) {
  return usePagedList([...keys.studies, "pages", q], "studies", (after) =>
    client.listStudyPage({ q, after, limit: STUDIES_PAGE }),
  );
}

export function useStudyQuery(client: ResearcherApi, id?: number): UseQueryResult<StudyResponse | null> {
  const targetId = id ?? client.studyId;
  return useQuery({
    queryKey: keys.study(targetId),
    queryFn: () => client.getStudy(targetId),
    // No access (or another refusal) won't change by asking again: only a server or network error is retried
    retry: (count, err) => count < 2 && !(err instanceof ResearcherApiError && err.status < 500),
  });
}

/** Creating a study (from scratch, an example or a recipe): cache it, and refresh the study list. */
function useNewStudyMutation<V>(mutationFn: (vars: V) => Promise<StudyResponse>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (study: StudyResponse) => {
      queryClient.setQueryData(keys.study(study.id), study);
      void queryClient.invalidateQueries({ queryKey: keys.studies });
    },
  });
}

export function useCreateStudyMutation(client: ResearcherApi): UseMutationResult<StudyResponse, Error, StudyCreate> {
  return useNewStudyMutation((body: StudyCreate) => client.createStudy(body));
}

/** The example studies (they don't change while the server runs). */
export function useExamplesQuery(client: ResearcherApi, enabled = true): UseQueryResult<ExampleSummary[]> {
  return useQuery({ queryKey: keys.examples, queryFn: () => client.listExamples(), staleTime: Infinity, enabled });
}

export function useCreateStudyFromExampleMutation(
  client: ResearcherApi,
): UseMutationResult<StudyResponse, Error, StudyFromExample> {
  return useNewStudyMutation((body: StudyFromExample) => client.createStudyFromExample(body));
}

export function useCreateStudyFromRecipeMutation(
  client: ResearcherApi,
): UseMutationResult<StudyResponse, Error, RecipeInput> {
  return useNewStudyMutation((body: RecipeInput) => client.createStudyFromRecipe(body));
}

export function useCopyStudyMutation(
  client: ResearcherApi,
): UseMutationResult<StudyResponse, Error, { id: number; body: StudyCopy }> {
  return useNewStudyMutation(({ id, body }: { id: number; body: StudyCopy }) => client.copyStudy(id, body));
}

export function useUpdateStudyMutation(
  client: ResearcherApi,
): UseMutationResult<StudyResponse, Error, { id: number; body: StudyWrite }> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }) => client.updateStudy(id, body),
    onSuccess: (study) => {
      queryClient.setQueryData(keys.study(study.id), study);
      void queryClient.invalidateQueries({ queryKey: keys.studies });
      // The participant id goes into the design's checks
      void queryClient.invalidateQueries({ queryKey: keys.pending(study.id) });
    },
  });
}

/** Deletes a study; `confirm` is its name, as the researcher typed it. */
export function useDeleteStudyMutation(
  client: ResearcherApi,
): UseMutationResult<void, Error, { id: number; confirm: string }> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, confirm }) => client.deleteStudy(id, confirm),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.studies });
    },
  });
}

export function useDesignVersionsQuery(client: ResearcherApi): UseQueryResult<DesignVersionMeta[]> {
  return useQuery({ queryKey: keys.designVersions(client.studyId), queryFn: () => client.listDesignVersions() });
}

export function useDesignVersionQuery(client: ResearcherApi, id: number | null): UseQueryResult<DesignVersion> {
  return useQuery({
    queryKey: keys.designVersion(client.studyId, id ?? -1),
    queryFn: () => client.getDesignVersion(id as number),
    enabled: id !== null,
  });
}

/** Whether the study's coders are a team or a crowd (contracts studyKind.ts). Undefined until the study is read. */
export function useStudyKind(client: ResearcherApi): StudyKind | undefined {
  return useStudyQuery(client).data?.kind;
}

export function useCreateDesignVersionMutation(
  client: ResearcherApi,
): UseMutationResult<DesignVersion, Error, DesignWrite> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: DesignWrite) => client.createDesignVersion(body),
    onSuccess: (version) => {
      queryClient.setQueryData(keys.designVersion(client.studyId, version.id), version);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.designVersions(client.studyId) }),
        queryClient.invalidateQueries({ queryKey: keys.pending(client.studyId) }),
      ]);
    },
  });
}

export function useUpdateDesignVersionMutation(
  client: ResearcherApi,
): UseMutationResult<DesignVersion, Error, { id: number; body: DesignWrite }> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }) => client.updateDesignVersion(id, body),
    onSuccess: (version) => {
      queryClient.setQueryData(keys.designVersion(client.studyId, version.id), version);
      void queryClient.invalidateQueries({ queryKey: keys.designVersions(client.studyId) });
      void queryClient.invalidateQueries({ queryKey: keys.pending(client.studyId) });
    },
  });
}

export function useDeleteDesignVersionMutation(client: ResearcherApi): UseMutationResult<void, Error, number> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => client.deleteDesignVersion(id),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.designVersions(client.studyId) }),
        queryClient.invalidateQueries({ queryKey: keys.pending(client.studyId) }),
      ]),
  });
}

/** The draft's units, or (`removed`) the removed ones. */
export function useUnitsQuery(client: ResearcherApi, removed = false): UseQueryResult<UnitMeta[]> {
  return useQuery({
    queryKey: removed ? [...keys.units(client.studyId), "removed"] : keys.units(client.studyId),
    queryFn: () => client.listUnits(removed),
  });
}

export function useUnitFieldsQuery(client: ResearcherApi): UseQueryResult<UnitField[]> {
  return useQuery({ queryKey: keys.unitFields(client.studyId), queryFn: () => client.getUnitFields() });
}

/** Replaces the design's unit fields (removed fields leave the draft units, and the draft design version may be new). */
export function useUnitFieldsMutation(client: ResearcherApi): UseMutationResult<UnitField[], Error, UnitField[]> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (fields: UnitField[]) => client.putUnitFields(fields),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.units(client.studyId) }),
        queryClient.invalidateQueries({ queryKey: keys.designVersions(client.studyId) }),
        queryClient.invalidateQueries({ queryKey: keys.pending(client.studyId) }),
      ]),
  });
}

export function useUnitPageQuery(client: ResearcherApi, query: UnitPageQuery): UseQueryResult<UnitPage> {
  return useQuery({
    queryKey: [...keys.unitPages(client.studyId), query],
    queryFn: () => client.listUnitPage(query),
    placeholderData: (previous) => previous,
  });
}

export function useCreateUnitsMutation(client: ResearcherApi) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UnitsCreateBody) => client.createUnits(body),
    // New fields go into the design: possibly a new draft design version; set columns into the sets
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.units(client.studyId) }),
        queryClient.invalidateQueries({ queryKey: keys.sets(client.studyId) }),
        queryClient.invalidateQueries({ queryKey: keys.coders(client.studyId) }),
        queryClient.invalidateQueries({ queryKey: keys.designVersions(client.studyId) }),
        queryClient.invalidateQueries({ queryKey: keys.pending(client.studyId) }),
      ]),
  });
}

/** What deleting, removing or restoring units changes: the units, their sets, the coders' units, the overview, what deploying would change. */
function unitsLeftOrBack(queryClient: QueryClient, studyId?: number) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: keys.units(studyId) }),
    queryClient.invalidateQueries({ queryKey: keys.coders(studyId) }),
    queryClient.invalidateQueries({ queryKey: keys.sets(studyId) }),
    queryClient.invalidateQueries({ queryKey: keys.overview(studyId) }),
    queryClient.invalidateQueries({ queryKey: keys.pending(studyId) }),
  ]);
}

/** Deletes units, or removes the coded and deployed ones, one request each. */
export function useDeleteUnitsMutation(client: ResearcherApi): UseMutationResult<void, Error, number[]> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ids: number[]) => {
      for (const id of ids) await client.deleteUnit(id);
    },
    // Also after a failure: the units before it are gone
    onSettled: () => unitsLeftOrBack(queryClient, client.studyId),
  });
}

/** Puts removed units back in the draft. */
export function useRestoreUnitsMutation(client: ResearcherApi): UseMutationResult<UnitResponse[], Error, number[]> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: number[]) => client.restoreUnits(ids),
    onSuccess: () => unitsLeftOrBack(queryClient, client.studyId),
  });
}

/** The draft's set groups, or (`live`) the deployed ones. */
export function useSetGroupsQuery(client: ResearcherApi, live = false): UseQueryResult<SetGroupResponse[]> {
  return useQuery({
    queryKey: [...keys.sets(client.studyId), live ? "live" : "draft"],
    queryFn: () => client.listSetGroups(live),
  });
}

/** Changing the draft's sets changes what deploying would change, and the overview. */
function useSetGroupMutation<T, V>(client: ResearcherApi, mutationFn: (vars: V) => Promise<T>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.sets(client.studyId) }),
        // The coders' units in the draft
        queryClient.invalidateQueries({ queryKey: keys.coders(client.studyId) }),
        queryClient.invalidateQueries({ queryKey: keys.pending(client.studyId) }),
        queryClient.invalidateQueries({ queryKey: keys.overview(client.studyId) }),
      ]),
  });
}

export function usePutSetGroupMutation(
  client: ResearcherApi,
): UseMutationResult<SetGroupResponse, Error, { group: string; body: SetGroupWrite }> {
  return useSetGroupMutation(client, ({ group, body }: { group: string; body: SetGroupWrite }) =>
    client.putSetGroup(group, body),
  );
}

/** Makes or replaces a set column from a unit field (each value a set). */
export function usePutSetGroupFromColumnMutation(
  client: ResearcherApi,
): UseMutationResult<SetGroupResponse, Error, { group: string; column: string }> {
  const queryClient = useQueryClient();
  return useSetGroupMutation(client, async ({ group, column }: { group: string; column: string }) => {
    const made = await client.putSetGroupFromColumn(group, column);
    // The column leaves the units' data and fields (and the design's draft)
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.units(client.studyId) }),
      queryClient.invalidateQueries({ queryKey: keys.designVersions(client.studyId) }),
    ]);
    return made;
  });
}

/** Divides units over a column's sets or the coder set's coders (the Units page's one dialog). */
export function useDivideUnitsMutation(
  client: ResearcherApi,
): UseMutationResult<DivideUnitsResult, Error, { group: string; body: DivideUnits }> {
  return useSetGroupMutation(client, ({ group, body }: { group: string; body: DivideUnits }) =>
    client.divideUnits(group, body),
  );
}

export function useDeleteSetGroupMutation(client: ResearcherApi): UseMutationResult<void, Error, string> {
  return useSetGroupMutation(client, (group: string) => client.deleteSetGroup(group));
}

/** How coders get units (the Coders page): the draft and what is deployed. */
export function useDistributionQuery(client: ResearcherApi): UseQueryResult<DistributionResponse> {
  return useQuery({ queryKey: keys.distribution(client.studyId), queryFn: () => client.getDistribution() });
}

/** Whether the researchers assign coders their units: the draft says so, or the deployed way does. */
export function useCoderSetsUsed(client: ResearcherApi): boolean {
  const data = useDistributionQuery(client).data;
  return !!data && (data.draft.mode === "own" || data.deployed?.mode === "own");
}

/**
 * Adds units to coders or takes uncoded units away (the draft's coder set):
 * the sets and the coders change.
 */
export function useAssignCoderUnitsMutation(client: ResearcherApi): UseMutationResult<void, Error, CoderUnitsAssign> {
  return useSetGroupMutation(client, (body: CoderUnitsAssign) => client.assignCoderUnits(body));
}

/** "Import assignments": the draft's coder set from a file. */
export function useImportAssignmentsMutation(client: ResearcherApi): UseMutationResult<void, Error, AssignmentsImport> {
  return useSetGroupMutation(client, (body: AssignmentsImport) => client.importAssignments(body));
}

/** Changes the draft distribution. */
export function useDistributionMutation(client: ResearcherApi): UseMutationResult<void, Error, DistributionWrite> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: DistributionWrite) => client.putDistribution(body),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.distribution(client.studyId) }),
        queryClient.invalidateQueries({ queryKey: keys.pending(client.studyId) }),
        // A team switching ways keeps only the units its coders coded
        queryClient.invalidateQueries({ queryKey: keys.sets(client.studyId) }),
        queryClient.invalidateQueries({ queryKey: keys.coders(client.studyId) }),
      ]),
  });
}

/** Sessions per page of a coder's sessions. */
const SESSIONS_PAGE = 100;

/**
 * A coder's sessions (by their id) with their progress, newest first, a
 * page at a time (kept up to date by live updates, admin/studyEvents.ts).
 */
export function useSessionPages(client: ResearcherApi, coder: string) {
  return usePagedList([...keys.sessions(client.studyId), "pages", coder], "sessions", (after) =>
    client.listSessions({ coder, after, limit: SESSIONS_PAGE }),
  );
}

/** The sessions whose coder asks to delete their answers (also those to delete later). */
export function useDeletionRequestsQuery(client: ResearcherApi): UseQueryResult<CoderProgress[]> {
  return useQuery({
    queryKey: [...keys.sessions(client.studyId), "requests"],
    queryFn: () => client.listDeletionRequests(),
  });
}

/**
 * The study's coders with their units, and the units in no coder's set:
 * with their names, email addresses and participant ids where the
 * researcher may see them, else by id and pseudo-ID.
 */
export function useCodersQuery(client: ResearcherApi): UseQueryResult<CoderList> {
  return useQuery({ queryKey: keys.coders(client.studyId), queryFn: () => codersWithDetails(client) });
}

/** The coders with their details, or without them for who may not see them (403). */
async function codersWithDetails(client: ResearcherApi): Promise<CoderList> {
  try {
    return await client.listCoders({ details: true });
  } catch (e) {
    if (e instanceof ResearcherApiError && e.status === 403) return client.listCoders();
    throw e;
  }
}

/** The study's coders by id, to show them by name (or pseudo-ID) and look them up (admin/coderNames.ts). */
export function useCoderNames(client: ResearcherApi): CoderNames {
  const coders = useCodersQuery(client).data?.coders;
  return useMemo(() => coderNames(coders ?? []), [coders]);
}

/**
 * Making coders, changing a coder's name, email address or pseudo-ID
 * (`update`), and how coders get units or whether they are blocked
 * (`change`); each refreshes the coders.
 */
export function useCoderMutations(client: ResearcherApi): {
  create: UseMutationResult<CodersCreated, Error, CodersCreate>;
  update: UseMutationResult<CoderResponse, Error, { coder: string; body: CoderPatch }>;
  change: UseMutationResult<CodersCreated, Error, CodersUpdate>;
} {
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: keys.coders(client.studyId) });
  return {
    create: useMutation({ mutationFn: (body: CodersCreate) => client.createCoders(body), onSuccess }),
    update: useMutation({
      mutationFn: ({ coder, body }: { coder: string; body: CoderPatch }) => client.updateCoder(coder, body),
      onSuccess,
    }),
    change: useMutation({ mutationFn: (body: CodersUpdate) => client.updateCoders(body), onSuccess }),
  };
}

/** Entries per page of the deletion log. */
const DELETIONS_PAGE = 50;

/** The study's deletion log (coders whose data was deleted), newest first, a page at a time. */
export function useCoderDeletionPages(client: ResearcherApi) {
  return usePagedList(keys.coderDeletions(client.studyId), "deletions", (after) =>
    client.listCoderDeletions({ after, limit: DELETIONS_PAGE }),
  );
}

/**
 * What the download may hold of coders' details besides the coders' own
 * (admin/coderDetails.ts `detailsOf`): a session that signed in with an
 * email address, and an entry of the deletion log that kept a participant
 * id; one of each at most.
 */
export function useOtherCoderDetails(client: ResearcherApi): {
  sessions: CoderProgress[];
  deletions: CoderDeletion[];
} {
  const sessions = useQuery({
    queryKey: [...keys.sessions(client.studyId), "signedIn"],
    queryFn: async () => (await client.listSessions({ signedIn: true, limit: 1 })).sessions,
  });
  const deletions = useQuery({
    queryKey: [...keys.coderDeletions(client.studyId), "kept"],
    queryFn: async () => (await client.listCoderDeletions({ kept: true, limit: 1 })).deletions,
  });
  return { sessions: sessions.data ?? [], deletions: deletions.data ?? [] };
}

/** Which of these participant ids were deleted (the deletion log's search). */
export function useDeletionSearch(client: ResearcherApi) {
  return useMutation({ mutationFn: (participantIds: string[]) => client.searchCoderDeletions(participantIds) });
}

/** Delete coders' data, now or later (a deletion request); both refresh the coder list (and the counts on the overview). */
export function useCoderDeletionMutations(client: ResearcherApi) {
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: keys.study(client.studyId) });
  return {
    remove: useMutation({ mutationFn: (select: DeleteCoders) => client.deleteCoders(select), onSuccess }),
    postpone: useMutation({ mutationFn: (sessionId: number) => client.postponeDeletion(sessionId), onSuccess }),
  };
}

export function useLinksQuery(client: ResearcherApi): UseQueryResult<LinkResponse[]> {
  return useQuery({ queryKey: keys.links(client.studyId), queryFn: () => client.listLinks() });
}

/** Change, revoke or renew a link; each refreshes the link list. */
function useLinkMutation<T, V>(client: ResearcherApi, mutationFn: (vars: V) => Promise<T>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.links(client.studyId) }),
  });
}

export function useRevokeLinkMutation(client: ResearcherApi) {
  return useLinkMutation(client, (id: number) => client.revokeLink(id));
}

export function useReopenLinkMutation(client: ResearcherApi) {
  return useLinkMutation(client, (id: number) => client.reopenLink(id));
}

export function useRenewLinkSecretMutation(client: ResearcherApi) {
  return useLinkMutation(client, (id: number) => client.renewLinkSecret(id));
}

export function useRecruiterPageQuery(client: ResearcherApi): UseQueryResult<RecruiterPage | null> {
  return useQuery({ queryKey: keys.recruiter(client.studyId), queryFn: () => client.getRecruiterPage() });
}

/** Make, renew or turn off the recruiter page; each refreshes it. */
export function useRecruiterPageMutations(client: ResearcherApi) {
  const queryClient = useQueryClient();
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: keys.recruiter(client.studyId) });
  return {
    create: useMutation({ mutationFn: () => client.createRecruiterPage(), onSuccess }),
    renew: useMutation({ mutationFn: () => client.renewRecruiterSecret(), onSuccess }),
    remove: useMutation({ mutationFn: () => client.deleteRecruiterPage(), onSuccess }),
  };
}

export function useOverviewQuery(
  client: ResearcherApi,
  { enabled = true }: { enabled?: boolean } = {},
): UseQueryResult<StudyOverview> {
  return useQuery({ queryKey: keys.overview(client.studyId), queryFn: () => client.getOverview(), enabled });
}

/** What deploying the drafts would change (docs/architecture.md §8.4). */
export function usePendingChangesQuery(client: ResearcherApi, enabled = true): UseQueryResult<PendingChanges> {
  return useQuery({ queryKey: keys.pending(client.studyId), queryFn: () => client.getPendingChanges(), enabled });
}

/**
 * What deploying would do (the server's dry run), for the Deploy page's
 * check when it opens: under the pending changes, so it is checked again
 * whenever they change. Off without a design version.
 */
export function useDeployCheckQuery(
  client: ResearcherApi,
  designVersionId: number | null,
): UseQueryResult<DeploymentPlan> {
  return useQuery({
    queryKey: [...keys.pending(client.studyId), "check", designVersionId],
    queryFn: () =>
      client.checkDeployment({ designVersionId: designVersionId!, units: true, distribution: true, active: true }),
    enabled: designVersionId !== null,
  });
}

/** The deployed versions, newest first. */
export function useDeploymentVersionsQuery(client: ResearcherApi, enabled = true): UseQueryResult<DeploymentVersion[]> {
  return useQuery({
    queryKey: keys.deploymentVersions(client.studyId),
    queryFn: () => client.listDeploymentVersions(),
    enabled,
  });
}

/** The live design version; null if the study was never deployed. */
export function useDeploymentQuery(client: ResearcherApi): UseQueryResult<DeploymentResponse | null> {
  return useQuery({ queryKey: keys.deployment(client.studyId), queryFn: () => client.getDeployment() });
}

/** The deployed study's progress per source of units (`enabled`: only once it is deployed). */
export function useDeploymentStatusQuery(client: ResearcherApi, enabled: boolean): UseQueryResult<DeploymentStatus> {
  return useQuery({
    queryKey: keys.deploymentStatus(client.studyId),
    queryFn: () => client.getDeploymentStatus(),
    enabled,
  });
}

/** The study's users and their roles (ADMIN only: others get an error). */
export function useStudyUsersQuery(client: ResearcherApi): UseQueryResult<StudyUserResponse[]> {
  const studyId = client.studyId!;
  return useQuery({ queryKey: keys.studyUsers(studyId), queryFn: () => client.getStudyUsers(studyId), retry: false });
}

/** Who is logged in: their address, to find them in a study's list of people. */
export function useMeQuery(client: ResearcherApi): UseQueryResult<MeResponse> {
  return useQuery({ queryKey: keys.me, queryFn: () => client.getMe(), staleTime: 60_000 });
}

/** ADMIN: the active API keys that reach the study (scripts, AI assistants). */
export function useStudyKeysQuery(client: ResearcherApi): UseQueryResult<StudyKey[]> {
  const studyId = client.studyId!;
  return useQuery({ queryKey: keys.studyKeys(studyId), queryFn: () => client.listStudyKeys(studyId), retry: false });
}

/** ADMIN: what API keys may do in the study, and its AI policy for MCP keys. */
export function useStudyKeySettingsQuery(client: ResearcherApi): UseQueryResult<StudyKeySettings> {
  const studyId = client.studyId!;
  return useQuery({
    queryKey: keys.studyKeySettings(studyId),
    queryFn: () => client.getStudyKeySettings(studyId),
    retry: false,
  });
}

/** Changes what keys may do in the study (web session, ADMIN). */
export function useStudyKeySettingsMutation(
  client: ResearcherApi,
): UseMutationResult<StudyKeySettings, Error, StudyKeySettingsWrite> {
  const queryClient = useQueryClient();
  const studyId = client.studyId!;
  return useMutation({
    mutationFn: (body: StudyKeySettingsWrite) => client.putStudyKeySettings(studyId, body),
    onSuccess: (settings) => queryClient.setQueryData(keys.studyKeySettings(studyId), settings),
  });
}

/** Replaces the study's users (the whole list). */
export function useStudyUsersMutation(client: ResearcherApi): UseMutationResult<void, Error, StudyUser[]> {
  const queryClient = useQueryClient();
  const studyId = client.studyId!;
  return useMutation({
    mutationFn: (users: StudyUser[]) => client.putStudyUsers(studyId, users),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.studyUsers(studyId) }),
  });
}

/** Pauses (no new units for coders) or resumes the live study, keeping its design. */
export function useDeploymentActiveMutation(
  client: ResearcherApi,
): UseMutationResult<DeploymentResponse, Error, { designVersionId: number; active: boolean }> {
  const queryClient = useQueryClient();
  return useMutation({
    // Keeps the deployed units and distribution: pausing deploys nothing
    mutationFn: (body) => client.putDeployment({ ...body, units: false, distribution: false }),
    onSuccess: (deployment) => {
      queryClient.setQueryData(keys.deployment(client.studyId), deployment);
      return queryClient.invalidateQueries({ queryKey: keys.study(client.studyId) });
    },
  });
}

/** Retires answers so units are coded again; refreshes everything that counts answers. */
export function useResetAnswersMutation(
  client: ResearcherApi,
): UseMutationResult<{ retired: number }, Error, ResetAnnotations> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ResetAnnotations) => client.resetAnnotations(body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.study(client.studyId) }),
  });
}

/** One unit with its data. */
export function useUnitQuery(client: ResearcherApi, id: number | null): UseQueryResult<UnitResponse> {
  return useQuery({
    queryKey: [...keys.units(client.studyId), "one", id],
    queryFn: () => client.getUnit(id!),
    enabled: id !== null,
  });
}

/**
 * What to deploy: a design version (the deployed one: keep it), whether the
 * draft units and sets too (default: not), and the draft of how coders get
 * units (default: it goes, as it always did).
 */
interface DeployVars {
  designVersionId: number;
  units?: boolean;
  distribution?: boolean;
  /** What returning coders who got new units are told; left out: unchanged. */
  newUnitsMessage?: string | null;
}

/**
 * `PUT /deployment`, keeping whether the study is live or paused as the
 * server has it now (asked, not taken from what this browser has loaded: a
 * deploy must not resume a study that was paused). A first deploy is live.
 */
export async function deployStudy(
  client: Pick<ResearcherApi, "studyId" | "getDeployment" | "putDeployment">,
  queryClient: QueryClient,
  { designVersionId, units = false, distribution = true, newUnitsMessage }: DeployVars,
): Promise<DeploymentResponse> {
  const current = await queryClient.fetchQuery({
    queryKey: keys.deployment(client.studyId),
    queryFn: () => client.getDeployment(),
  });
  return client.putDeployment({
    designVersionId,
    units,
    distribution,
    active: current ? current.active : true,
    ...(newUnitsMessage !== undefined ? { newUnitsMessage } : {}),
  });
}

/**
 * Deploys (`PUT /deployment`, docs/architecture.md §8.4) a design version,
 * and optionally the draft units, keeping the study's active/paused state.
 * The deployed version becomes read only, so the design versions are
 * refetched too.
 */
function useDeployMutation(client: ResearcherApi): UseMutationResult<DeploymentResponse, Error, number | DeployVars> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: number | DeployVars) =>
      deployStudy(client, queryClient, typeof vars === "number" ? { designVersionId: vars } : vars),
    onSuccess: (deployment) => {
      queryClient.setQueryData(keys.deployment(client.studyId), deployment);
      void queryClient.invalidateQueries({ queryKey: keys.pending(client.studyId) });
      void queryClient.invalidateQueries({ queryKey: keys.deploymentVersions(client.studyId) });
      void queryClient.invalidateQueries({ queryKey: keys.overview(client.studyId) });
      void queryClient.invalidateQueries({ queryKey: keys.links(client.studyId) });
      void queryClient.invalidateQueries({ queryKey: keys.sets(client.studyId) });
      // The coders' deployed units
      void queryClient.invalidateQueries({ queryKey: keys.coders(client.studyId) });
      void queryClient.invalidateQueries({
        queryKey: ["admin", "study", client.studyId ?? "current", "designVersion"],
      });
      return queryClient.invalidateQueries({ queryKey: keys.designVersions(client.studyId) });
    },
  });
}

/** Deploys (`useDeployMutation`): resolves with the deployment, rejects with the server's error. */
export function useDeploy(client: ResearcherApi): (vars: DeployVars) => Promise<DeploymentResponse> {
  const deploy = useDeployMutation(client);
  return (vars) => deploy.mutateAsync(vars);
}

/** How coders answered each question so far. Loaded once; the Results page's Refresh asks again. */
export function useResultsAnswersQuery(client: ResearcherApi): UseQueryResult<ResultsAnswers> {
  return useQuery({
    queryKey: keys.results(client.studyId, "answers"),
    queryFn: () => client.getResultsAnswers(),
    staleTime: Infinity,
  });
}

/** Agreement per unit-loop question so far. Loaded once; Refresh asks again. */
export function useResultsAgreementQuery(client: ResearcherApi): UseQueryResult<ResultsAgreement> {
  return useQuery({
    queryKey: keys.results(client.studyId, "agreement"),
    queryFn: () => client.getResultsAgreement(),
    staleTime: Infinity,
  });
}

/** Units two or more coders answered, most disagreement first. Loaded once; Refresh asks again. */
export function useResultUnitsQuery(client: ResearcherApi): UseQueryResult<ResultsUnits> {
  return useQuery({
    queryKey: keys.results(client.studyId, "units"),
    queryFn: () => client.listResultUnits(),
    staleTime: Infinity,
  });
}

/** One unit's answers (under the results key: Refresh asks again). */
export function useResultUnitQuery(client: ResearcherApi, unitId: number | null): UseQueryResult<ResultsUnit> {
  return useQuery({
    queryKey: [...keys.results(client.studyId, "unit"), unitId],
    queryFn: () => client.getResultUnit(unitId!),
    enabled: unitId !== null,
    staleTime: Infinity,
  });
}

/** Per coder session: units, time per unit, practice tries. Loaded once; Refresh asks again. */
export function useResultCodersQuery(client: ResearcherApi): UseQueryResult<ResultsCoders> {
  return useQuery({
    queryKey: keys.results(client.studyId, "coders"),
    queryFn: () => client.listResultCoders(),
    staleTime: Infinity,
  });
}

/** Per coder id, the units they were shown or answered (to keep them when dividing units again). */
export function useCoderUnitsQuery(client: ResearcherApi, enabled = true): UseQueryResult<CoderUnits> {
  return useQuery({
    queryKey: [...keys.coders(client.studyId), "units"],
    queryFn: () => client.listCoderUnits(),
    enabled,
  });
}

/** The user's connections: for the Connections page, and to suggest addresses when adding coders or researchers. */
export function useConnectionsQuery(client: ResearcherApi): UseQueryResult<Connection[]> {
  return useQuery({ queryKey: keys.connections, queryFn: () => client.listConnections() });
}

/** Replaces the user's own tags on a connection. */
export function useConnectionTagsMutation(
  client: ResearcherApi,
): UseMutationResult<string[], Error, { userId: number; tags: string[] }> {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, tags }) => client.putConnectionTags(userId, tags),
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.connections }),
  });
}

/** The browsers the user is logged in on. */
export function useLoginSessionsQuery(client: ResearcherApi): UseQueryResult<LoginSession[]> {
  return useQuery({ queryKey: keys.loginSessions, queryFn: () => client.listLoginSessions() });
}

/** How many entries a page of account activity or a study's history has. */
const LOG_PAGE = 20;

/** The user's recent account activity, a page at a time (newest first). */
export function useAccountActivityQuery(
  client: ResearcherApi,
): UseInfiniteQueryResult<InfiniteData<AccountActivityPage, number | undefined>> {
  return useInfiniteQuery({
    queryKey: keys.accountActivity,
    queryFn: ({ pageParam }) => client.listAccountActivity({ before: pageParam, limit: LOG_PAGE }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => page.next,
  });
}

/** The study's history, a page at a time (newest first). */
export function useStudyHistoryQuery(
  client: ResearcherApi,
): UseInfiniteQueryResult<InfiniteData<StudyHistory, number | undefined>> {
  return useInfiniteQuery({
    queryKey: keys.history(client.studyId),
    queryFn: ({ pageParam }) => client.getStudyHistory({ before: pageParam, limit: LOG_PAGE }),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page) => page.next,
  });
}

/** Ends one of the user's other sessions (`id`), or all of them (`"others"`). */
export function useEndLoginSessionsMutation(
  client: ResearcherApi,
): UseMutationResult<unknown, Error, number | "others"> {
  const queryClient = useQueryClient();
  return useMutation<unknown, Error, number | "others">({
    mutationFn: (which) => (which === "others" ? client.endOtherLoginSessions() : client.endLoginSession(which)),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.loginSessions }),
        queryClient.invalidateQueries({ queryKey: keys.accountActivity }),
      ]),
  });
}
