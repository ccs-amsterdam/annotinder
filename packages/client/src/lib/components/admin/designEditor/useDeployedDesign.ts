import { useMemo } from "react";
import { designItems } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useDeploymentQuery, useDesignVersionQuery, useOverviewQuery } from "../../../admin/queries";
import { deployedOptionValues } from "../../../design/deployedValues";
import { finishedPerLoop } from "../../../design/loops";

/**
 * What the editor needs from the deployed design: its items, its answer
 * values (label edits don't change them: OptionsEditor), and the units
 * coders finished per loop (deleting a loop they worked in asks first).
 */
export function useDeployedDesign(client: ResearcherApi, readOnly: boolean) {
  const deployment = useDeploymentQuery(client).data ?? null;
  const deployed = useDesignVersionQuery(client, deployment?.designVersionId ?? null).data ?? null;
  const deployedItems = useMemo(() => (deployed ? designItems(deployed) : null), [deployed]);
  const deployedValues = useMemo(() => deployedOptionValues(deployedItems), [deployedItems]);
  const overview = useOverviewQuery(client, { enabled: deployment !== null && !readOnly }).data;
  const loopProgress = useMemo(() => finishedPerLoop(overview?.loops ?? []), [overview]);
  return { deployedItems, deployedValues, loopProgress };
}
