import type { ResearcherApi } from "../api/httpResearcherApi";
import { useDeployCheckQuery, useDeploymentQuery, useDesignVersionsQuery, usePendingChangesQuery } from "./queries";
import { describeVersions } from "../design/versions";
import { deployErrorLines } from "./deployErrors";
import { describeUnitChanges, hasUnitChanges } from "./unitChanges";

/** What waits to be deployed, for the menu's Deploy button. */
export interface DeployState {
  /** What a deployed study's drafts change compared with what coders get; empty: nothing (or not deployed); null while loading. */
  pending: string[] | null;
  /** Why deploying them is blocked (the deploy check's errors), if it is. */
  blocked: string | null;
}

/** The deployed study's pending changes, and whether the deploy check blocks them. */
export function useDeployState(client: ResearcherApi): DeployState {
  const deployment = useDeploymentQuery(client).data;
  const pending = usePendingChangesQuery(client, !!deployment).data;
  const designVersionsQuery = useDesignVersionsQuery(client);
  const versions = describeVersions(designVersionsQuery.data ?? [], deployment?.designVersionId ?? null);
  // Only a draft (not frozen) design version counts: an older version is restored in the editor first
  const draftId =
    pending?.designVersionId !== null && pending?.designVersionId === versions.draftId ? versions.draftId : null;
  const loaded = deployment !== undefined && designVersionsQuery.data !== undefined && (!deployment || !!pending);
  const parts =
    deployment && pending
      ? [
          hasUnitChanges(pending.units) && `units ${describeUnitChanges(pending.units)}`,
          draftId !== null && `design draft v${versions.numberOf(draftId)}`,
          pending.distribution && "how coders get units",
        ].filter((p): p is string => typeof p === "string")
      : [];
  // The same check the Deploy page runs (and caches): the draft's, or else the live version's
  const checkId = parts.length > 0 ? (versions.draftId ?? deployment!.designVersionId) : null;
  const errors = deployErrorLines(useDeployCheckQuery(client, checkId).data?.errors ?? []);
  return { pending: loaded ? parts : null, blocked: errors.length > 0 ? errors.map((e) => e.text).join(" ") : null };
}
