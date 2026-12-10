import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useDesignVersionsQuery, useStudyQuery, useUnitsQuery } from "../../../admin/queries";
import type { TabId } from "../../../admin/tabs";

/** Why Design and Coders wait: a new study starts with its units. */
export const UNITS_FIRST = "Upload units first, or say on the Units page that this study has no units";

/**
 * The pages that wait for the units: Design and Coders, in a study without
 * units, without a design, that the researcher didn't say has no units.
 * Nothing waits while any of that isn't known yet.
 */
export function useLockedPages(client: ResearcherApi): ReadonlySet<TabId> {
  const study = useStudyQuery(client).data;
  return lockedPages(study?.noUnits, useUnitsQuery(client).data?.length, useDesignVersionsQuery(client).data?.length);
}

/** `useLockedPages` from what is known (undefined: not yet). */
export function lockedPages(noUnits?: boolean, units?: number, designs?: number): ReadonlySet<TabId> {
  const waits = noUnits === false && units === 0 && designs === 0;
  return new Set<TabId>(waits ? ["Design", "Coders"] : []);
}
