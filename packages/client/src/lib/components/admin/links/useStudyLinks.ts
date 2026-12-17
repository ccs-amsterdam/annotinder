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
 * researcher) fills in.
 */
export function useStudyLinks(client: ResearcherApi) {
  const linksQuery = useLinksQuery(client);
  const deployment = useDeploymentQuery(client).data;
  // Links name the study by its public id
  const study = useStudyQuery(client).data;
  const version = useDesignVersionQuery(client, deployment?.designVersionId ?? null).data;
  const session = sessionItem((version ? designItems(version) : []) as TopLevelItem[]);
  const params = linkParams(session, study?.participantParam ?? null);
  const urlParams = linkParamPlaceholders(params);
  const linkOf = (link: LinkResponse) => codeLinkWithParams(study?.publicId ?? "", link.secret, urlParams);
  const links = linksQuery.data ?? [];
  return {
    loading: linksQuery.isLoading,
    deployed: !!deployment,
    study,
    session,
    params,
    linkOf,
    active: links.filter((l) => !l.retiredAt),
    retired: links.filter((l) => l.retiredAt),
  };
}
