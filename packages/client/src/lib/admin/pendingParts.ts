import type { ResearcherApi } from "../api/httpResearcherApi";
import { useDeploymentQuery, useDesignVersionsQuery, usePendingChangesQuery } from "./queries";
import { describeVersions } from "../design/versions";
import { describeUnitChanges, hasUnitChanges } from "./unitChanges";

/** What a deployed study's drafts change compared with what coders get; empty: nothing (or not deployed). */
export function usePendingParts(client: ResearcherApi): string[] {
  const deployment = useDeploymentQuery(client).data;
  const pending = usePendingChangesQuery(client, !!deployment).data;
  const designVersionsQuery = useDesignVersionsQuery(client);
  const versions = describeVersions(designVersionsQuery.data ?? [], deployment?.designVersionId ?? null);
  // Only a draft (not frozen) design version counts: an older version is restored in the editor first
  const draftId =
    pending?.designVersionId !== null && pending?.designVersionId === versions.draftId ? versions.draftId : null;

  if (!deployment || !pending || !designVersionsQuery.data) return [];
  const unitsChanged = hasUnitChanges(pending.units);
  return [
    unitsChanged && `units ${describeUnitChanges(pending.units)}`,
    draftId !== null && `design draft v${versions.numberOf(draftId)}`,
    pending.distribution && "the unit distribution",
    pending.join && "how coders join",
  ].filter((p): p is string => typeof p === "string");
}
