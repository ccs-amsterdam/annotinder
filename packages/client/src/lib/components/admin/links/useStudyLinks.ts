import {
  designItems,
  linkParamPlaceholders,
  linkParams,
  sessionItem,
  type LinkResponse,
  type TopLevelItem,
} from "@annotinder/contracts";
import type { ResearcherApi } from "../../../api/httpResearcherApi";
import { useDesignVersionQuery, useDeploymentQuery, useLinksQuery, useStudyQuery } from "../../../admin/queries";
import { codeLinkWithParams } from "../../../session/coderSession";

/**
 * The study's links (the first deploy makes its link), and each one's URL
 * with the URL parameters it takes as placeholders, which the panel (or the
 * researcher) fills in. The participant id is the deployed Coders setup's
 * (the draft's waits for a deploy).
 */
export function useStudyLinks(client: ResearcherApi) {
  const linksQuery = useLinksQuery(client);
  const deployment = useDeploymentQuery(client).data;
  // Links name the study by its public id
  const study = useStudyQuery(client).data;
  const version = useDesignVersionQuery(client, deployment?.designVersionId ?? null).data;
  const session = sessionItem((version ? designItems(version) : []) as TopLevelItem[]);
  const participantParam = deployment ? deployment.setup.participantParam : (study?.participantParam ?? null);
  const params = linkParams(session, participantParam);
  const urlParams = linkParamPlaceholders(params);
  const linkOf = (link: LinkResponse) => codeLinkWithParams(study?.publicId ?? "", link.secret, urlParams);
  const links = linksQuery.data ?? [];
  return {
    loading: linksQuery.isLoading,
    deployed: !!deployment,
    study,
    /** The deployed Coders setup (who can join, the participant id); null before the first deploy. */
    setup: deployment?.setup ?? null,
    session,
    params,
    linkOf,
    active: links.filter((l) => !l.retiredAt),
    retired: links.filter((l) => l.retiredAt),
  };
}
