import { distributionDivide, type DeploymentStatus, type Divide } from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useDeploymentQuery, useDeploymentStatusQuery, useDistributionQuery } from "../../../admin/queries";
import { HelpButton } from "../../../help/HelpButton";
import { queueProgressText } from "./distributionText";

/**
 * The progress of the units that still need coders, on the Coders page:
 * per queue of the deployed study that divides units, how many units have
 * their least coders, and the most. Their numbers are the setup's.
 */
export function DivideCard({ client }: { client: ResearcherApi }) {
  const live = !!useDeploymentQuery(client).data;
  const deployed = useDistributionQuery(client).data?.deployed;
  const divide = deployed && distributionDivide(deployed);
  const sources = useDeploymentStatusQuery(client, live && !!divide).data?.sources ?? [];
  const queues = sources.filter((s) => s.queue === "shared");
  if (!divide || queues.length === 0) return null;
  return (
    <section aria-label="Units that still need coders" className="flex flex-col gap-2 rounded-lg border p-4">
      <h3 className="flex items-center gap-1.5 text-base font-medium">
        Units that still need coders <HelpButton topic="shared-queues" label="Help: units that still need coders" />
      </h3>
      <QueueProgress queues={queues} divide={divide} />
    </section>
  );
}

function QueueProgress({ queues, divide }: { queues: DeploymentStatus["sources"]; divide: Divide }) {
  return (
    <ul className="flex flex-col gap-0.5 text-sm">
      {queues.map((q) => (
        <li key={`${q.loop}/${q.set}`}>
          {queues.length > 1 && `${q.title}: `}
          {queueProgressText(q, divide)}
        </li>
      ))}
    </ul>
  );
}
