import { studyInvite } from "@annotinder/contracts";
import type { ResearcherApi } from "../../api/httpResearcherApi";
import { hasUnitChanges } from "../../admin/unitChanges";
import { deployPanelKey } from "../../admin/deploy";
import { deployErrorLines, type FixPage } from "../../admin/deployErrors";
import { Button } from "@/components/ui/button";
import { DeployPanel } from "./DeployPanel";
import { InviteChecks } from "./coders/InviteChecks";
import { UnassignedNotice } from "./coders/UnassignedNotice";
import { DeployErrors } from "./deploy/DeployErrors";
import { useDeployAction, useDeployPageData } from "./deploy/useDeployPage";
import {
  AllDeployed,
  DeployedNotice,
  DeployPageLoading,
  DeploysSection,
  LiveStatus,
  NoDesignYet,
} from "./deploy/DeployPageSections";

/**
 * Deploy › Deploy (docs/client.md §7, "Versions and deploying"): what is
 * saved but not deployed yet (the design's draft, draft units and sets), and
 * deploying it. The editor only saves; deploying happens here. The deploy
 * check (the server's dry run) runs when the page opens: with errors, the
 * page shows them, each with the way to the page that fixes it, and
 * nothing else. With expert coders, also what deploying asks of them (an
 * email address where they sign in) and the units no coder has.
 */
export function DeployPage({ client, onOpen }: { client: ResearcherApi; onOpen: (page: FixPage) => void }) {
  const { loading, deployment, versions, pending, candidateId, candidate, live, study, check } =
    useDeployPageData(client);
  const { warnings, deployFor } = useDeployAction(client);
  if (loading || !study) return <DeployPageLoading />;

  const liveNumber = deployment ? versions.numberOf(deployment.designVersionId) : null;
  const candidateNumber = candidateId !== null ? (versions.numberOf(candidateId) ?? 0) : 0;
  // Who codes, and how they get in: the study's (the Coders page)
  const invite = studyInvite(study.coderKind, study.crowd);
  const errors = deployErrorLines(check.data?.errors ?? []);
  // Units or which units coders get: deployed with or without a new design
  const otherChanges = !!pending && (hasUnitChanges(pending.units) || pending.distribution);
  const openCoders = (
    <Button variant="link" className="h-auto p-0" onClick={() => onOpen("Coders")}>
      Open Coders
    </Button>
  );

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      {/* Pausing the live study: here, with deploying, not on the overview (it stops coders) */}
      {deployment && <LiveStatus client={client} deployment={deployment} />}
      {warnings && <DeployedNotice warnings={warnings} openCoders={openCoders} />}
      {check.error && <p className="text-sm text-destructive">The deploy check failed: {check.error.message}</p>}
      {errors.length > 0 ? (
        <DeployErrors lines={errors} onOpen={onOpen} />
      ) : (
        <>
          {/* Also when everything is deployed: deleting a coder leaves deployed units without one */}
          {invite && <InviteChecks client={client} invite={invite} />}
          <UnassignedNotice client={client}>{openCoders}</UnassignedNotice>
          {candidate === null && !otherChanges && deployment ? (
            <AllDeployed liveNumber={liveNumber} />
          ) : candidate === null && !deployment ? (
            <NoDesignYet onOpenDesign={() => onOpen("Design")} />
          ) : (
            <DeployPanel
              key={deployPanelKey(candidate)}
              client={client}
              studyReopenMinutes={study.reopenMinutes}
              version={candidate}
              versionNumber={candidateNumber}
              live={live}
              liveNumber={liveNumber}
              onDeploy={deployFor(study, deployment)}
            />
          )}
        </>
      )}
      {deployment && <DeploysSection client={client} />}
    </div>
  );
}
