import { designItems, redirectSettings, type StudyResponse, type TimeToFinish } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useDesignVersionQuery, useDesignVersionsQuery } from "../../../admin/queries";

/** A study's time to finish, as the form holds it (the date as a `Date`). */
export const timeToFinishOf = (study: StudyResponse): TimeToFinish => ({
  finishMinutes: study.finishMinutes ?? null,
  finishBy: study.finishBy ? new Date(study.finishBy) : null,
});

/** The end items' redirect settings in the latest design version, and any URL already set. */
export function useRedirectSettings(client: ResearcherApi, study: StudyResponse): string[] {
  const designVersions = useDesignVersionsQuery(client).data ?? [];
  const latest = useDesignVersionQuery(client, designVersions.at(-1)?.id ?? null).data;
  return [
    ...new Set([...(latest ? redirectSettings(designItems(latest)) : []), ...Object.keys(study.redirectUrls ?? {})]),
  ];
}
