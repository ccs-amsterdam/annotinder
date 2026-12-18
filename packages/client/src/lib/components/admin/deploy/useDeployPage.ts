import { useState } from "react";
import type { DeployIssue, DeploymentResponse, DesignVersion, StudyResponse } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import {
  useDeploy,
  useDeployCheckQuery,
  useDeploymentQuery,
  useDesignVersionQuery,
  useDesignVersionsQuery,
  usePendingChangesQuery,
  useStudyQuery,
  useUpdateDesignVersionMutation,
  useUpdateStudyMutation,
} from "../../../admin/queries";
import { describeVersions } from "../../../design/versions";
import type { DeployParts, DeploySettings } from "../DeployPanel";

/**
 * What the Deploy page shows: the deployment, the design version to deploy
 * (`candidate`) and the live one, the study, what else is pending, and the
 * deploy check. `loading` until the page can show it.
 */
export function useDeployPageData(client: ResearcherApi) {
  const deploymentQuery = useDeploymentQuery(client);
  const deployment = deploymentQuery.data ?? null;
  const designVersionsQuery = useDesignVersionsQuery(client);
  const versions = describeVersions(designVersionsQuery.data ?? [], deployment?.designVersionId ?? null);
  const pending = usePendingChangesQuery(client, !!deployment).data;
  // Before the first deploy, the latest version; after it, the draft (an older version is restored in the editor first)
  const candidateId = deployment ? versions.draftId : versions.currentId;
  const candidate = useDesignVersionQuery(client, candidateId).data ?? null;
  const live = useDesignVersionQuery(client, deployment?.designVersionId ?? null).data ?? null;
  const study = useStudyQuery(client).data ?? null;
  const check = useDeployCheckQuery(client, candidateId ?? deployment?.designVersionId ?? null);
  // The study too: the panel starts from its settings
  const loading =
    deploymentQuery.isLoading ||
    designVersionsQuery.isLoading ||
    (candidateId !== null && !candidate) ||
    !study ||
    check.isLoading;
  return { loading, deployment, versions, pending, candidateId, candidate, live, study, check };
}

/** The deploy panel's `onDeploy`. */
type OnDeploy = (
  version: DesignVersion | null,
  note: string,
  parts: DeployParts,
  settings: DeploySettings,
) => Promise<unknown>;

/**
 * Deploying from the Deploy page: `deployFor` makes the deploy panel's
 * handler, which first saves a changed reopen time (the study's) and version
 * note, then deploys. `warnings`: the last deploy's, null before one.
 */
export function useDeployAction(client: ResearcherApi) {
  const deploy = useDeploy(client);
  const updateDesignVersion = useUpdateDesignVersionMutation(client);
  const updateStudy = useUpdateStudyMutation(client);
  // Kept here: shown after the page has moved on to what is (not) deployed now
  const [warnings, setWarnings] = useState<DeployIssue[] | null>(null);

  const deployFor =
    (study: StudyResponse, deployment: DeploymentResponse | null): OnDeploy =>
    async (version, note, { units, distribution }, settings) => {
      if (settings.reopenMinutes !== undefined && settings.reopenMinutes !== study.reopenMinutes) {
        await updateStudy.mutateAsync({
          id: study.id,
          body: { name: study.name, archived: study.archived, reopenMinutes: settings.reopenMinutes },
        });
      }
      if (version && note !== (version.note ?? "")) {
        await updateDesignVersion.mutateAsync({
          id: version.id,
          body: { note: note || undefined, items: version.items, revision: version.revision },
        });
      }
      const result = await deploy({
        designVersionId: version?.id ?? deployment!.designVersionId,
        units,
        distribution,
        ...(settings.newUnitsMessage !== undefined ? { newUnitsMessage: settings.newUnitsMessage } : {}),
      });
      setWarnings(result.warnings ?? []);
      return result;
    };
  return { warnings, deployFor };
}
